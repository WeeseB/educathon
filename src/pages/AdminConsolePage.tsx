import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRightLeft,
  BarChart3,
  Building2,
  Check,
  ChevronDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  KeyRound,
  LogOut,
  Menu,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { TopNav } from '../components/TopNav';
import {
  CoursesContinuityTab,
  type AdminCourseRow,
} from '../components/admin/CoursesContinuityTab';
import {
  FacultyAndStaffTab,
  type StaffWithCourses,
} from '../components/admin/FacultyAndStaffTab';
import { InstitutionalAnalyticsTab } from '../components/admin/InstitutionalAnalyticsTab';
import {
  StudentsDirectoryTab,
  type AdminStudentRow,
} from '../components/admin/StudentsDirectoryTab';
import {
  StaffPasswordChangeCard,
  StaffSignInCard,
} from '../components/auth/StaffAuthCards';
import { AccessibleModal } from '../components/ui/AccessibleModal';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n/translations';
import { getInstitutionTerminology } from '../lib/institutionProfile';
import { validatePasswordStrength } from '../lib/rbacPolicy';
import type {
  AcademicTermStructure,
  AdminAuditEntry,
  InstitutionRecord,
  InstitutionType,
} from '../types/rbac';

type AdminSection =
  | 'analytics'
  | 'faculty'
  | 'courses'
  | 'students'
  | 'it_admins'
  | 'institutions'
  | 'audit';

interface AccessibleInstitutionSummary {
  institution: InstitutionRecord;
  itAdminCount: number;
  professorCount: number;
  courseCount: number;
  studentCount: number;
}

interface WorkspacePayload {
  institution: InstitutionRecord;
  staff: StaffWithCourses[];
  courses: AdminCourseRow[];
  students: AdminStudentRow[];
  auditLogs: AdminAuditEntry[];
}

interface IssuedCredentialSlip {
  roleLabel: string;
  fullName: string;
  identifierLabel: string;
  identifierValue: string;
  temporaryPassword: string;
}

function escapeCsvField(val: string): string {
  if (/[",\r\n]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export const AdminConsolePage: React.FC = () => {
  const {
    authReady,
    staffIdentity,
    isStaffAuthenticated,
    isAdminAuthenticated,
    isPlatformAdmin,
    isStudentAuthenticated,
    studentIdentity,
    isParentAuthenticated,
    parentIdentity,
    claimBootstrapAdmin,
    signInWithGoogle,
    signInWithPasscode,
    signOutAll,
    signOutStudent,
    signOutParent,
    getStaffAuthHeaders,
    authError,
    clearAuthError,
  } = useApp();
  const { t } = useI18n();

  const isReadOnlyDean = staffIdentity?.role === 'academic_dean';

  // Bootstrap status for unauthenticated state
  const [bootLoading, setBootLoading] = useState(true);
  const [bootstrapRequired, setBootstrapRequired] = useState(false);
  const [requiresSetupToken, setRequiresSetupToken] = useState(false);
  const [hasPlatformPasscodeEnv, setHasPlatformPasscodeEnv] = useState(false);

  // First-run setup form state
  const [setupFullName, setSetupFullName] = useState('');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [showSetupPw, setShowSetupPw] = useState(false);
  const [setupInstitutionType, setSetupInstitutionType] =
    useState<InstitutionType>('university');
  const [setupInstitutionName, setSetupInstitutionName] = useState('');
  const [setupShortCode, setSetupShortCode] = useState('');
  const [setupDomain, setSetupDomain] = useState('');
  const [setupCountry, setSetupCountry] = useState('Lebanon');
  const [setupToken, setSetupToken] = useState('');
  const [setupError, setSetupError] = useState<string | null>(null);
  const [setupBusy, setSetupBusy] = useState(false);

  // Optional Server Passcode disclosure when PLATFORM_ADMIN_PASSCODE is configured
  const [showPasscodeForm, setShowPasscodeForm] = useState(false);
  const [passcodeValue, setPasscodeValue] = useState('');
  const [passcodeBusy, setPasscodeBusy] = useState(false);
  const [passcodeError, setPasscodeError] = useState<string | null>(null);

  // Authenticated Admin Console state
  const [activeSection, setActiveSection] = useState<AdminSection>('faculty');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [institutionsList, setInstitutionsList] = useState<AccessibleInstitutionSummary[]>([]);
  const [selectedInstitutionId, setSelectedInstitutionId] = useState<string>('');
  const [workspace, setWorkspace] = useState<WorkspacePayload | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  // Issued One-Time Credential Slip
  const [issuedSlip, setIssuedSlip] = useState<IssuedCredentialSlip | null>(null);
  const [copiedSlip, setCopiedSlip] = useState(false);

  // Create Tenant Modal (Platform Admin)
  const [showTenantModal, setShowTenantModal] = useState(false);
  const [tenantName, setTenantName] = useState('');
  const [tenantShortCode, setTenantShortCode] = useState('');
  const [tenantDomain, setTenantDomain] = useState('');
  const [tenantCountry, setTenantCountry] = useState('Lebanon');
  const [tenantAcademicYear, setTenantAcademicYear] = useState('2026–2027');
  const [tenantType, setTenantType] = useState<InstitutionType>('university');
  const [tenantTermStructure, setTenantTermStructure] =
    useState<AcademicTermStructure>('semester_15w');
  const [tenantMinorPrivacy, setTenantMinorPrivacy] = useState(false);
  const [tenantSsoGoogle, setTenantSsoGoogle] = useState(true);
  const [tenantParentPortal, setTenantParentPortal] = useState(false);
  const [tenantBusy, setTenantBusy] = useState(false);
  const [tenantError, setTenantError] = useState<string | null>(null);

  // Edit Institution Modal
  const [editInstTarget, setEditInstTarget] = useState<InstitutionRecord | null>(null);
  const [editInstName, setEditInstName] = useState('');
  const [editInstShortCode, setEditInstShortCode] = useState('');
  const [editInstDomain, setEditInstDomain] = useState('');
  const [editInstCountry, setEditInstCountry] = useState('');
  const [editInstAcademicYear, setEditInstAcademicYear] = useState('');
  const [editInstType, setEditInstType] = useState<InstitutionType>('university');
  const [editInstTerm, setEditInstTerm] = useState<AcademicTermStructure>('semester_15w');
  const [editInstMinorPrivacy, setEditInstMinorPrivacy] = useState(false);
  const [editInstSsoGoogle, setEditInstSsoGoogle] = useState(false);
  const [editInstParentPortal, setEditInstParentPortal] = useState(false);
  const [editInstBusy, setEditInstBusy] = useState(false);
  const [editInstError, setEditInstError] = useState<string | null>(null);

  // Suspend Institution Confirmation Modal
  const [suspendInstTarget, setSuspendInstTarget] = useState<InstitutionRecord | null>(null);
  const [suspendBusy, setSuspendBusy] = useState(false);

  // Audit Log Search & Filter
  const [auditSearch, setAuditSearch] = useState('');
  const [auditCategoryFilter, setAuditCategoryFilter] = useState<
    'all' | 'staff' | 'course' | 'student' | 'parent' | 'institution' | 'security'
  >('all');

  useEffect(() => {
    if (isReadOnlyDean) {
      setActiveSection('analytics');
    }
  }, [isReadOnlyDean]);

  const loadBootstrapStatus = useCallback(async () => {
    setBootLoading(true);
    try {
      const res = await fetch('/api/admin/bootstrap-status');
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setBootstrapRequired(Boolean(data.bootstrapRequired));
        setHasPlatformPasscodeEnv(Boolean(data.hasPlatformPasscodeEnv));
        setRequiresSetupToken(Boolean(data.requiresSetupToken));
      }
    } catch {
      // ignore transient network check
    } finally {
      setBootLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isStaffAuthenticated) {
      void loadBootstrapStatus();
    }
  }, [isStaffAuthenticated, loadBootstrapStatus]);

  const loadInstitutions = useCallback(async (): Promise<string> => {
    const headers = await getStaffAuthHeaders();
    const res = await fetch('/api/admin/institutions', { headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (isReadOnlyDean && staffIdentity?.institutionId) {
        setSelectedInstitutionId(staffIdentity.institutionId);
        return staffIdentity.institutionId;
      }
      throw new Error(data.error || 'Unable to load accessible institutions.');
    }
    const items = (data.institutions || []) as AccessibleInstitutionSummary[];
    setInstitutionsList(items);

    const preferredId =
      selectedInstitutionId && items.some((i) => i.institution.id === selectedInstitutionId)
        ? selectedInstitutionId
        : staffIdentity?.institutionId &&
          items.some((i) => i.institution.id === staffIdentity.institutionId)
        ? staffIdentity.institutionId
        : items[0]?.institution.id || staffIdentity?.institutionId || '';

    if (preferredId && preferredId !== selectedInstitutionId) {
      setSelectedInstitutionId(preferredId);
    }
    return preferredId;
  }, [getStaffAuthHeaders, isReadOnlyDean, selectedInstitutionId, staffIdentity?.institutionId]);

  const loadWorkspace = useCallback(
    async (instId?: string) => {
      if (isReadOnlyDean) return;
      const targetId = instId || selectedInstitutionId;
      if (!targetId) return;
      setLoadingWorkspace(true);
      setWorkspaceError(null);
      try {
        const headers = await getStaffAuthHeaders();
        const res = await fetch(`/api/admin/institutions/${targetId}/workspace`, {
          headers,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Unable to load institution IT workspace.');
        }
        setWorkspace({
          institution: data.institution as InstitutionRecord,
          staff: (data.staff || []) as StaffWithCourses[],
          courses: (data.courses || []) as AdminCourseRow[],
          students: (data.students || []) as AdminStudentRow[],
          auditLogs: (data.auditLogs || []) as AdminAuditEntry[],
        });
      } catch (err) {
        setWorkspaceError(
          err instanceof Error ? err.message : 'Unable to load institution IT workspace.'
        );
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [getStaffAuthHeaders, isReadOnlyDean, selectedInstitutionId]
  );

  const refreshAll = useCallback(async () => {
    try {
      const targetId = await loadInstitutions();
      if (targetId && !isReadOnlyDean) {
        await loadWorkspace(targetId);
      }
    } catch (err) {
      setWorkspaceError(
        err instanceof Error ? err.message : 'Unable to refresh console.'
      );
    }
  }, [isReadOnlyDean, loadInstitutions, loadWorkspace]);

  useEffect(() => {
    if (isAdminAuthenticated && !staffIdentity?.mustChangePassword) {
      void refreshAll();
    }
  }, [isAdminAuthenticated, staffIdentity?.mustChangePassword]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (
      isAdminAuthenticated &&
      !staffIdentity?.mustChangePassword &&
      selectedInstitutionId &&
      !isReadOnlyDean
    ) {
      void loadWorkspace(selectedInstitutionId);
    }
  }, [
    selectedInstitutionId,
    isAdminAuthenticated,
    staffIdentity?.mustChangePassword,
    isReadOnlyDean,
    loadWorkspace,
  ]);

  const activeInstitution = useMemo(() => {
    if (workspace?.institution && workspace.institution.id === selectedInstitutionId) {
      return workspace.institution;
    }
    const fromList = institutionsList.find(
      (i) => i.institution.id === selectedInstitutionId
    )?.institution;
    return fromList ?? workspace?.institution ?? null;
  }, [workspace?.institution, institutionsList, selectedInstitutionId]);

  const term = useMemo(
    () =>
      getInstitutionTerminology(
        activeInstitution?.institutionType ?? staffIdentity?.institutionType,
        activeInstitution?.termStructure
      ),
    [activeInstitution?.institutionType, activeInstitution?.termStructure, staffIdentity?.institutionType]
  );

  const handleBootstrapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError(null);
    clearAuthError();
    if (setupPassword !== setupConfirmPassword) {
      setSetupError('Passwords do not match.');
      return;
    }
    const pwCheck = validatePasswordStrength(setupPassword);
    if (!pwCheck.valid) {
      setSetupError(pwCheck.reason || 'Choose a stronger password.');
      return;
    }
    setSetupBusy(true);
    try {
      const { institution } = await claimBootstrapAdmin({
        fullName: setupFullName.trim(),
        email: setupEmail.trim(),
        password: setupPassword,
        institutionName: setupInstitutionName.trim(),
        institutionShortCode: setupShortCode.trim() || undefined,
        institutionDomain: setupDomain.trim() || undefined,
        country: setupCountry.trim() || 'Lebanon',
        institutionType: setupInstitutionType,
        setupToken: setupToken.trim() || undefined,
      });
      setBootstrapRequired(false);
      setSelectedInstitutionId(institution.id);
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : 'Initial setup failed.');
    } finally {
      setSetupBusy(false);
    }
  };

  const handlePasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasscodeError(null);
    clearAuthError();
    setPasscodeBusy(true);
    try {
      await signInWithPasscode({ passcode: passcodeValue });
      setPasscodeValue('');
    } catch (err) {
      setPasscodeError(err instanceof Error ? err.message : 'Invalid passcode.');
    } finally {
      setPasscodeBusy(false);
    }
  };

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    setTenantError(null);
    setTenantBusy(true);
    try {
      const headers = await getStaffAuthHeaders();
      const res = await fetch('/api/admin/institutions', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: tenantName.trim(),
          shortCode: tenantShortCode.trim().toUpperCase(),
          domain: tenantDomain.trim().toLowerCase(),
          country: tenantCountry.trim() || 'Lebanon',
          academicYear: tenantAcademicYear.trim() || '2026–2027',
          institutionType: tenantType,
          termStructure: tenantTermStructure,
          minorPrivacyMode: tenantMinorPrivacy,
          ssoGoogleEnabled: tenantSsoGoogle,
          parentPortalEnabled: tenantParentPortal,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not provision institution.');
      const newInst = data.institution as InstitutionRecord;
      setShowTenantModal(false);
      setTenantName('');
      setTenantShortCode('');
      setTenantDomain('');
      await loadInstitutions();
      setSelectedInstitutionId(newInst.id);
      setActiveSection('it_admins');
    } catch (err) {
      setTenantError(err instanceof Error ? err.message : 'Tenant creation failed.');
    } finally {
      setTenantBusy(false);
    }
  };

  const openEditInstitution = (inst: InstitutionRecord) => {
    setEditInstError(null);
    setEditInstTarget(inst);
    setEditInstName(inst.name);
    setEditInstShortCode(inst.shortCode);
    setEditInstDomain(inst.domain);
    setEditInstCountry(inst.country);
    setEditInstAcademicYear(inst.academicYear);
    setEditInstType(inst.institutionType || 'university');
    setEditInstTerm(
      inst.termStructure ||
        (inst.institutionType === 'school' ? 'trimester_36w' : 'semester_15w')
    );
    setEditInstMinorPrivacy(Boolean(inst.minorPrivacyMode));
    setEditInstSsoGoogle(Boolean(inst.ssoGoogleEnabled));
    setEditInstParentPortal(Boolean(inst.parentPortalEnabled));
  };

  const handleSaveInstitutionEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editInstTarget) return;
    setEditInstError(null);
    setEditInstBusy(true);
    try {
      const headers = await getStaffAuthHeaders();
      const res = await fetch(`/api/admin/institutions/${editInstTarget.id}`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editInstName.trim(),
          shortCode: editInstShortCode.trim().toUpperCase(),
          domain: editInstDomain.trim().toLowerCase(),
          country: editInstCountry.trim(),
          academicYear: editInstAcademicYear.trim(),
          institutionType: editInstType,
          termStructure: editInstTerm,
          minorPrivacyMode: editInstMinorPrivacy,
          ssoGoogleEnabled: editInstSsoGoogle,
          parentPortalEnabled: editInstParentPortal,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Unable to update institution settings.');
      setEditInstTarget(null);
      await refreshAll();
    } catch (err) {
      setEditInstError(
        err instanceof Error ? err.message : 'Unable to update institution settings.'
      );
    } finally {
      setEditInstBusy(false);
    }
  };

  const executeTenantStatusChange = async (
    inst: InstitutionRecord,
    nextStatus: 'active' | 'suspended'
  ) => {
    setSuspendBusy(true);
    try {
      const headers = await getStaffAuthHeaders();
      const res = await fetch(`/api/admin/institutions/${inst.id}`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update tenant status.');
      setSuspendInstTarget(null);
      await refreshAll();
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'Could not update tenant status.');
    } finally {
      setSuspendBusy(false);
    }
  };

  const copyCredentialSlip = async () => {
    if (!issuedSlip) return;
    const text = [
      `ConceptLens — ${issuedSlip.roleLabel}`,
      `Name: ${issuedSlip.fullName}`,
      `${issuedSlip.identifierLabel}: ${issuedSlip.identifierValue}`,
      `Temporary Password / Passcode: ${issuedSlip.temporaryPassword}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSlip(true);
      window.setTimeout(() => setCopiedSlip(false), 2500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const filteredAuditLogs = useMemo(() => {
    const logs = workspace?.auditLogs || [];
    const q = auditSearch.trim().toLowerCase();
    return logs
      .filter((entry) => {
        if (auditCategoryFilter === 'all') return true;
        if (auditCategoryFilter === 'staff') return entry.action.startsWith('staff_');
        if (auditCategoryFilter === 'course') return entry.action.startsWith('course_');
        if (auditCategoryFilter === 'student') return entry.action.startsWith('student_');
        if (auditCategoryFilter === 'parent') return entry.action.startsWith('parent_');
        if (auditCategoryFilter === 'institution') {
          return (
            entry.action.startsWith('institution_') || entry.action === 'platform_bootstrap'
          );
        }
        if (auditCategoryFilter === 'security') return entry.action === 'security_lockout';
        return true;
      })
      .filter((entry) => {
        if (!q) return true;
        return (
          entry.actorName.toLowerCase().includes(q) ||
          entry.targetLabel.toLowerCase().includes(q) ||
          entry.summary.toLowerCase().includes(q) ||
          entry.action.toLowerCase().includes(q)
        );
      });
  }, [workspace?.auditLogs, auditSearch, auditCategoryFilter]);

  const handleExportAuditCsv = async () => {
    const targetInstId = selectedInstitutionId || workspace?.institution.id;
    const shortCode = activeInstitution?.shortCode || 'INST';
    if (targetInstId) {
      try {
        const headers = await getStaffAuthHeaders();
        const res = await fetch(
          `/api/admin/institutions/${targetInstId}/audit-export.csv`,
          { headers }
        );
        if (res.ok) {
          const text = await res.text();
          const blob = new Blob([text], { type: 'text/csv;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `ConceptLens_${shortCode}_Audit_Log.csv`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
          return;
        }
      } catch {
        // Fall through to client export of filteredAuditLogs
      }
    }

    const header = ['Timestamp', 'Action', 'Actor', 'Actor Role', 'Target', 'Summary']
      .map(escapeCsvField)
      .join(',');
    const rows = filteredAuditLogs.map((e) =>
      [e.timestamp, e.action, e.actorName, e.actorRole, e.targetLabel, e.summary]
        .map(escapeCsvField)
        .join(',')
    );
    const csv = '\uFEFF' + [header, ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ConceptLens_${shortCode}_Audit_Log.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const metrics = useMemo(() => {
    const staff = workspace?.staff || [];
    const activeEducators = staff.filter(
      (s) => (s.role === 'professor' || s.role === 'academic_dean') && s.status === 'active'
    ).length;
    const totalEducators = staff.filter(
      (s) => s.role === 'professor' || s.role === 'academic_dean'
    ).length;
    const itAdmins = staff.filter(
      (s) => s.role === 'institution_admin' && s.status === 'active'
    ).length;
    const coursesCount = workspace?.courses.length || 0;
    const unassignedCourses = (workspace?.courses || []).filter(
      (c) => c.ownerStatus !== 'active'
    ).length;
    const studentsCount = workspace?.students.length || 0;
    return {
      activeEducators,
      totalEducators,
      itAdmins,
      coursesCount,
      unassignedCourses,
      studentsCount,
    };
  }, [workspace]);

  const facultySectionLabel =
    activeInstitution?.institutionType === 'school'
      ? 'Teachers & Leadership'
      : 'Faculty & Leadership';

  const navItems: Array<{
    id: AdminSection;
    label: string;
    count?: number;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }> = [
    {
      id: 'analytics',
      label: t('admin.analyticsTab'),
      icon: BarChart3,
      visible: true,
    },
    {
      id: 'faculty',
      label: facultySectionLabel,
      count: metrics.totalEducators,
      icon: Users,
      visible: !isReadOnlyDean,
    },
    {
      id: 'courses',
      label:
        activeInstitution?.institutionType === 'school'
          ? t('admin.classesTab')
          : t('admin.coursesTab'),
      count: metrics.coursesCount,
      icon: ArrowRightLeft,
      visible: !isReadOnlyDean,
    },
    {
      id: 'students',
      label: t('admin.studentsTab'),
      count: metrics.studentsCount,
      icon: GraduationCap,
      visible: !isReadOnlyDean,
    },
    {
      id: 'it_admins',
      label: t('admin.itAdminsTab'),
      count: metrics.itAdmins,
      icon: UserCheck,
      visible: !isReadOnlyDean,
    },
    {
      id: 'institutions',
      label: t('admin.tenantsTab'),
      count: institutionsList.length,
      icon: Building2,
      visible: isPlatformAdmin && !isReadOnlyDean,
    },
    {
      id: 'audit',
      label: t('admin.auditTab'),
      icon: FileText,
      visible: !isReadOnlyDean,
    },
  ];

  const visibleNavItems = navItems.filter((i) => i.visible);
  const currentNavItem =
    visibleNavItems.find((i) => i.id === activeSection) || visibleNavItems[0];

  // =========================================================================
  // LOADING STATE
  // =========================================================================
  if (!authReady || (!isStaffAuthenticated && bootLoading)) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
        <TopNav />
        <main className="max-w-lg mx-auto px-4 py-20 text-center">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Verifying institutional console session…
          </p>
        </main>
      </div>
    );
  }

  // =========================================================================
  // GATE 1: AUTHENTICATED AS NON-ADMIN (EDUCATOR, STUDENT, OR PARENT) -> 403
  // =========================================================================
  if (
    (isStaffAuthenticated && !isAdminAuthenticated) ||
    (!isStaffAuthenticated && (isStudentAuthenticated || isParentAuthenticated))
  ) {
    const currentLabel = staffIdentity
      ? `${staffIdentity.fullName} (${staffIdentity.email} · Educator)`
      : studentIdentity
      ? `${studentIdentity.firstName} ${studentIdentity.lastName} (ID ${studentIdentity.studentId} · Student)`
      : parentIdentity
      ? `${parentIdentity.fullName} (${parentIdentity.accessCodeId} · Guardian)`
      : 'Non-administrative account';

    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
        <TopNav />
        <main className="max-w-lg mx-auto px-4 py-16">
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-xs space-y-4"
          >
            <div className="w-11 h-11 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400 flex items-center justify-center">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                403 Access Restricted
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
                Institutional Leadership &amp; IT Only
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                You are currently signed in as <strong>{currentLabel}</strong>. Educator, student,
                and guardian accounts do not have permission to view or manage institutional
                administration.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              {staffIdentity ? (
                <Link
                  to="/professor"
                  className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Return to Educator Portal
                </Link>
              ) : studentIdentity ? (
                <Link
                  to="/student"
                  className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Return to Student Portal
                </Link>
              ) : (
                <Link
                  to="/parent"
                  className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Return to Parent Portal
                </Link>
              )}
              <button
                type="button"
                onClick={() => {
                  if (staffIdentity) void signOutAll();
                  else if (studentIdentity) void signOutStudent();
                  else void signOutParent();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out &amp; Switch Account</span>
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // =========================================================================
  // GATE 2: FIRST-RUN PLATFORM & INSTITUTION SETUP (ONE-TIME BOOTSTRAP)
  // =========================================================================
  if (!isStaffAuthenticated && bootstrapRequired) {
    const combinedSetupError = setupError || authError;
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
        <TopNav />
        <main className="max-w-xl mx-auto px-4 py-12">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-xs">
            <BrandLogo variant="main" size="md" showTagline />
            <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
              One-Time Initial Setup
            </p>
            <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Initialize Platform Owner &amp; First Institution
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Claim the primary Platform Administrator account and register your first university or
              K-12 school tenant. Once completed, this setup form locks permanently.
            </p>

            {combinedSetupError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
              >
                {combinedSetupError}
              </div>
            )}

            <form onSubmit={handleBootstrapSubmit} className="mt-5 space-y-4">
              {requiresSetupToken && (
                <div>
                  <label
                    htmlFor="boot-setup-token"
                    className="block text-xs font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300 mb-1.5"
                  >
                    Server Setup Token (Required)
                  </label>
                  <input
                    id="boot-setup-token"
                    type="password"
                    required
                    value={setupToken}
                    onChange={(e) => setSetupToken(e.target.value)}
                    placeholder="Enter INITIAL_SETUP_TOKEN from server environment"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="boot-admin-name"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    Platform Owner Name
                  </label>
                  <input
                    id="boot-admin-name"
                    required
                    value={setupFullName}
                    onChange={(e) => setSetupFullName(e.target.value)}
                    placeholder="Wissam Boustany"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label
                    htmlFor="boot-admin-email"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    Administrator Email
                  </label>
                  <input
                    id="boot-admin-email"
                    type="email"
                    required
                    value={setupEmail}
                    onChange={(e) => setSetupEmail(e.target.value)}
                    placeholder="admin@institution.edu"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="boot-admin-pw"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    Administrator Password
                  </label>
                  <div className="relative">
                    <input
                      id="boot-admin-pw"
                      type={showSetupPw ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={setupPassword}
                      onChange={(e) => setSetupPassword(e.target.value)}
                      placeholder="8+ chars, letters & numbers"
                      className="w-full px-3 pr-9 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSetupPw((v) => !v)}
                      aria-label={showSetupPw ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-2 p-1 text-slate-400 hover:text-slate-700"
                    >
                      {showSetupPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="boot-admin-pw-confirm"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="boot-admin-pw-confirm"
                    type={showSetupPw ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={setupConfirmPassword}
                    onChange={(e) => setSetupConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3.5">
                <div>
                  <span className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                    Institution Type
                  </span>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setSetupInstitutionType('university')}
                      aria-pressed={setupInstitutionType === 'university'}
                      className={`px-3 py-2.5 rounded-xl border text-left text-xs transition-colors cursor-pointer ${
                        setupInstitutionType === 'university'
                          ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/50 text-indigo-950 dark:text-indigo-200 font-semibold'
                          : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <span className="block font-bold">University / Higher Ed</span>
                      <span className="text-[11px] opacity-80">
                        Courses, CLOs, PLOs &amp; Semesters
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSetupInstitutionType('school')}
                      aria-pressed={setupInstitutionType === 'school'}
                      className={`px-3 py-2.5 rounded-xl border text-left text-xs transition-colors cursor-pointer ${
                        setupInstitutionType === 'school'
                          ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/50 text-teal-950 dark:text-teal-200 font-semibold'
                          : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <span className="block font-bold">School (K-12)</span>
                      <span className="text-[11px] opacity-80">
                        Classes, Objectives, Standards &amp; Parents
                      </span>
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="boot-inst-name"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    First University or School Name
                  </label>
                  <input
                    id="boot-inst-name"
                    required
                    value={setupInstitutionName}
                    onChange={(e) => setSetupInstitutionName(e.target.value)}
                    placeholder={
                      setupInstitutionType === 'school'
                        ? 'Collège Saint-Joseph / International School'
                        : 'American University / Université Saint-Joseph'
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="boot-inst-code"
                      className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5"
                    >
                      Short Code
                    </label>
                    <input
                      id="boot-inst-code"
                      value={setupShortCode}
                      onChange={(e) => setSetupShortCode(e.target.value)}
                      placeholder={setupInstitutionType === 'school' ? 'CSJ' : 'USJ'}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 uppercase font-mono"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="boot-inst-domain"
                      className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5"
                    >
                      Email Domain
                    </label>
                    <input
                      id="boot-inst-domain"
                      value={setupDomain}
                      onChange={(e) => setSetupDomain(e.target.value)}
                      placeholder={
                        setupInstitutionType === 'school' ? 'csj.edu.lb' : 'usj.edu.lb'
                      }
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="boot-inst-country"
                      className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5"
                    >
                      Country
                    </label>
                    <input
                      id="boot-inst-country"
                      value={setupCountry}
                      onChange={(e) => setSetupCountry(e.target.value)}
                      placeholder="Lebanon"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={setupBusy}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 dark:hover:bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {setupBusy
                    ? 'Initializing Platform…'
                    : 'Complete Initial Setup & Open Console'}
                </span>
              </button>
            </form>

            <div className="relative my-5">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200 dark:border-slate-800" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-white dark:bg-slate-900 px-2.5 text-slate-500">
                  or Platform Owner Google Sign-In
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void signInWithGoogle().catch(() => {})}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              <span>Sign In as Authorized Platform Owner</span>
            </button>
          </div>
        </main>
      </div>
    );
  }

  // =========================================================================
  // GATE 3: UNAUTHENTICATED IT ADMIN / LEADERSHIP SIGN-IN
  // =========================================================================
  if (!isStaffAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
        <TopNav />
        <main className="max-w-md mx-auto px-4 py-12 space-y-4">
          <StaffSignInCard
            badgeText="Institution Console"
            heading="Institution Leadership & IT Administration"
            description="Sign in with your IT Administrator, Academic Dean / Principal, or Platform Owner credentials to view institutional outcome compliance or manage accounts."
          />

          {hasPlatformPasscodeEnv && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <button
                type="button"
                aria-expanded={showPasscodeForm}
                onClick={() => setShowPasscodeForm((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Platform Owner Server Passcode</span>
                </span>
                <span className="text-slate-400">{showPasscodeForm ? 'Hide' : 'Open'}</span>
              </button>

              {showPasscodeForm && (
                <form onSubmit={handlePasscodeSubmit} className="mt-3 space-y-2.5">
                  {passcodeError && (
                    <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                      {passcodeError}
                    </p>
                  )}
                  <label htmlFor="platform-passcode-input" className="sr-only">
                    Platform Administrator Passcode
                  </label>
                  <input
                    id="platform-passcode-input"
                    type="password"
                    required
                    value={passcodeValue}
                    onChange={(e) => setPasscodeValue(e.target.value)}
                    placeholder="Enter server PLATFORM_ADMIN_PASSCODE"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <button
                    type="submit"
                    disabled={passcodeBusy}
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 dark:bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    {passcodeBusy ? 'Verifying…' : 'Verify Server Passcode'}
                  </button>
                </form>
              )}
            </div>
          )}
        </main>
      </div>
    );
  }

  // =========================================================================
  // GATE 4: MANDATORY TEMPORARY PASSWORD CHANGE FOR NEW ADMIN / DEAN
  // =========================================================================
  if (staffIdentity?.mustChangePassword) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
        <TopNav />
        <main className="max-w-lg mx-auto px-4 py-14">
          <StaffPasswordChangeCard />
        </main>
      </div>
    );
  }

  // =========================================================================
  // AUTHENTICATED INSTITUTION CONSOLE
  // =========================================================================
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <TopNav />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col lg:flex-row gap-6">
        {/* COMPACT MOBILE SECTION DRAWER (< lg) */}
        <div className="lg:hidden no-print rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              {isPlatformAdmin && institutionsList.length > 0 ? (
                <select
                  aria-label="Active University or School"
                  value={selectedInstitutionId}
                  onChange={(e) => {
                    setSelectedInstitutionId(e.target.value);
                    setIssuedSlip(null);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-white"
                >
                  {institutionsList.map((item) => (
                    <option key={item.institution.id} value={item.institution.id}>
                      {item.institution.shortCode} — {item.institution.name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {activeInstitution
                    ? `${activeInstitution.shortCode} — ${activeInstitution.name}`
                    : staffIdentity?.institutionName}
                </div>
              )}
            </div>

            {visibleNavItems.length > 1 && (
              <button
                type="button"
                onClick={() => setMobileNavOpen((v) => !v)}
                aria-expanded={mobileNavOpen}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 text-xs font-semibold shrink-0 cursor-pointer"
              >
                <Menu className="w-3.5 h-3.5" />
                <span>{currentNavItem?.label}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${
                    mobileNavOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
            )}
          </div>

          {mobileNavOpen && visibleNavItems.length > 1 && (
            <nav
              aria-label="Admin sections mobile"
              className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800"
            >
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveSection(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    {item.count !== undefined && (
                      <span className="font-mono text-[11px] opacity-85">{item.count}</span>
                    )}
                  </button>
                );
              })}
            </nav>
          )}
        </div>

        {/* DESKTOP LEFT SIDEBAR (>= lg) */}
        <aside className="hidden lg:block w-64 shrink-0 space-y-4 no-print">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                {isPlatformAdmin
                  ? 'Platform Owner Console'
                  : isReadOnlyDean
                  ? 'Academic Leadership View'
                  : 'Institution IT Console'}
              </p>
              <div className="mt-1 font-display text-sm font-bold text-slate-900 dark:text-white truncate">
                {staffIdentity?.fullName}
              </div>
              <div className="text-xs font-mono text-slate-500 truncate">
                {staffIdentity?.email}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
              <label
                htmlFor="admin-institution-switcher"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
              >
                Active University / School
              </label>
              {isPlatformAdmin && institutionsList.length > 0 ? (
                <select
                  id="admin-institution-switcher"
                  value={selectedInstitutionId}
                  onChange={(e) => {
                    setSelectedInstitutionId(e.target.value);
                    setIssuedSlip(null);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-white"
                >
                  {institutionsList.map((item) => (
                    <option key={item.institution.id} value={item.institution.id}>
                      {item.institution.shortCode} — {item.institution.name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-900 dark:text-white">
                  {activeInstitution
                    ? `${activeInstitution.shortCode} — ${activeInstitution.name}`
                    : staffIdentity?.institutionName}
                </div>
              )}
            </div>
          </div>

          <nav
            aria-label="Institution Console sections"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 space-y-1"
          >
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </span>
                  {item.count !== undefined && (
                    <span className="font-mono tabular-nums text-[11px] opacity-80">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => void signOutAll()}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out of Console</span>
          </button>
        </aside>

        {/* MAIN ADMIN WORKSPACE */}
        <main className="flex-1 min-w-0 space-y-5">
          {/* Page Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  {activeInstitution
                    ? activeInstitution.name
                    : staffIdentity?.institutionName || 'Institution Console'}
                </h1>
                {activeInstitution && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    {activeInstitution.institutionType === 'school'
                      ? 'School (K-12)'
                      : 'University / Higher Ed'}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {activeInstitution
                  ? `${activeInstitution.domain} · ${activeInstitution.country} · Academic Year ${activeInstitution.academicYear}`
                  : 'Institutional compliance, educator provisioning, course handovers, and student governance.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
              {!isReadOnlyDean && activeInstitution && (
                <button
                  type="button"
                  onClick={() => openEditInstitution(activeInstitution)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Institution Settings</span>
                </button>
              )}

              {isPlatformAdmin && !isReadOnlyDean && (
                <button
                  type="button"
                  onClick={() => {
                    setTenantError(null);
                    setShowTenantModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Tenant</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void refreshAll()}
                disabled={loadingWorkspace}
                aria-label="Refresh workspace"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingWorkspace ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {/* ONE-TIME ISSUED CREDENTIAL SLIP */}
          {issuedSlip && (
            <div
              role="region"
              aria-label="Issued temporary credentials"
              className="rounded-xl border border-teal-300 dark:border-teal-800 bg-teal-50/90 dark:bg-teal-950/40 p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-teal-800 dark:text-teal-300">
                    One-Time Credential Slip — Copy Before Closing
                  </p>
                  <p className="text-xs text-teal-900 dark:text-teal-200 mt-0.5">
                    Share these credentials securely with <strong>{issuedSlip.fullName}</strong> (
                    {issuedSlip.roleLabel}). Secrets are stored hashed and cannot be viewed again.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIssuedSlip(null)}
                  aria-label="Dismiss credential slip"
                  className="p-1 text-teal-700 dark:text-teal-300 hover:opacity-75 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-white dark:bg-slate-900 rounded-lg border border-teal-200 dark:border-teal-900 p-3 text-xs">
                <div>
                  <span className="block text-[11px] uppercase tracking-wider text-slate-500">
                    {issuedSlip.identifierLabel}
                  </span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {issuedSlip.identifierValue}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] uppercase tracking-wider text-slate-500">
                    Temporary Password / Passcode
                  </span>
                  <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-300">
                    {issuedSlip.temporaryPassword}
                  </span>
                </div>
                <div className="flex items-center sm:justify-end">
                  <button
                    type="button"
                    onClick={() => void copyCredentialSlip()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    {copiedSlip ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Credentials</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {workspaceError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
            >
              {workspaceError}
            </div>
          )}

          {/* KPI SUMMARY STRIP FOR IT ADMINS (hidden on analytics tab since analytics has its own 5 KPIs) */}
          {!isReadOnlyDean && activeSection !== 'analytics' && (
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3.5">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Active {facultySectionLabel}
                </div>
                <div className="mt-1 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {metrics.activeEducators}
                </div>
                <div className="mt-1 text-xs text-slate-500 tabular-nums">
                  {metrics.totalEducators} total provisioned
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Managed {term.coursePlural}
                </div>
                <div className="mt-1 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {metrics.coursesCount}
                </div>
                <div className="mt-1 text-xs text-slate-500 tabular-nums">
                  {metrics.unassignedCourses > 0
                    ? `${metrics.unassignedCourses} awaiting reassignment`
                    : `All assigned to active ${term.educatorPlural.toLowerCase()}`}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Student Directory
                </div>
                <div className="mt-1 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {metrics.studentsCount}
                </div>
                <div className="mt-1 text-xs text-slate-500">{term.studentIdLabel} accounts</div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  IT Administrators
                </div>
                <div className="mt-1 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {metrics.itAdmins}
                </div>
                <div className="mt-1 text-xs text-slate-500">Authorized console operators</div>
              </div>
            </div>
          )}

          {/* SECTION VIEWS */}
          {activeSection === 'analytics' &&
            (selectedInstitutionId || staffIdentity?.institutionId) && (
              <InstitutionalAnalyticsTab
                institutionId={selectedInstitutionId || staffIdentity?.institutionId || ''}
                institutionName={activeInstitution?.name || staffIdentity?.institutionName}
                institutionType={
                  activeInstitution?.institutionType || staffIdentity?.institutionType
                }
                termStructure={activeInstitution?.termStructure}
                getAuthHeaders={getStaffAuthHeaders}
              />
            )}

          {activeSection === 'faculty' && workspace && !isReadOnlyDean && (
            <FacultyAndStaffTab
              mode="professor"
              institutionId={workspace.institution.id}
              institutionName={workspace.institution.name}
              institutionType={workspace.institution.institutionType}
              termStructure={workspace.institution.termStructure}
              currentActorId={staffIdentity?.id || ''}
              isPlatformAdmin={isPlatformAdmin}
              staffList={workspace.staff}
              allProfessorsInInstitution={workspace.staff}
              getAuthHeaders={getStaffAuthHeaders}
              onRefresh={refreshAll}
              onIssuedCredential={(slip) => setIssuedSlip(slip)}
            />
          )}

          {activeSection === 'it_admins' && workspace && !isReadOnlyDean && (
            <FacultyAndStaffTab
              mode="institution_admin"
              institutionId={workspace.institution.id}
              institutionName={workspace.institution.name}
              institutionType={workspace.institution.institutionType}
              termStructure={workspace.institution.termStructure}
              currentActorId={staffIdentity?.id || ''}
              isPlatformAdmin={isPlatformAdmin}
              staffList={workspace.staff}
              allProfessorsInInstitution={workspace.staff}
              getAuthHeaders={getStaffAuthHeaders}
              onRefresh={refreshAll}
              onIssuedCredential={(slip) => setIssuedSlip(slip)}
            />
          )}

          {activeSection === 'courses' && workspace && !isReadOnlyDean && (
            <CoursesContinuityTab
              courses={workspace.courses}
              professors={workspace.staff}
              institutionType={workspace.institution.institutionType}
              getAuthHeaders={getStaffAuthHeaders}
              onRefresh={refreshAll}
            />
          )}

          {activeSection === 'students' && workspace && !isReadOnlyDean && (
            <StudentsDirectoryTab
              institutionId={workspace.institution.id}
              institutionName={workspace.institution.name}
              institutionType={workspace.institution.institutionType}
              students={workspace.students}
              getAuthHeaders={getStaffAuthHeaders}
              onRefresh={refreshAll}
              onIssuedCredential={(slip) => setIssuedSlip(slip)}
            />
          )}

          {activeSection === 'institutions' && isPlatformAdmin && !isReadOnlyDean && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    University &amp; K-12 School Tenants
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Each institution has isolated courses/classes, students, family access codes,
                    and IT administrators.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTenantError(null);
                    setShowTenantModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Provision University / School</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Institution</th>
                      <th className="px-4 py-3 font-semibold">Type &amp; Domain</th>
                      <th className="px-4 py-3 font-semibold">IT Admins</th>
                      <th className="px-4 py-3 font-semibold">Staff / Offerings</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {institutionsList.map((row) => {
                      const rowTerm = getInstitutionTerminology(row.institution.institutionType);
                      const courseWord =
                        row.courseCount === 1
                          ? rowTerm.courseSingular.toLowerCase()
                          : rowTerm.coursePlural.toLowerCase();
                      const staffWord =
                        row.institution.institutionType === 'school'
                          ? row.professorCount === 1
                            ? 'teacher'
                            : 'teachers'
                          : 'faculty';

                      return (
                        <tr
                          key={row.institution.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                        >
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              <span className="font-mono text-indigo-700 dark:text-indigo-400">
                                {row.institution.shortCode}
                              </span>{' '}
                              — {row.institution.name}
                            </div>
                            <div className="text-xs text-slate-500">
                              Academic Year {row.institution.academicYear} ·{' '}
                              {row.institution.country}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                            <div className="font-semibold text-slate-800 dark:text-slate-200">
                              {row.institution.institutionType === 'school'
                                ? 'School (K-12)'
                                : 'University'}
                            </div>
                            <div className="font-mono text-[11px]">{row.institution.domain}</div>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs tabular-nums">
                            {row.itAdminCount}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs tabular-nums">
                            {row.professorCount} {staffWord} · {row.courseCount} {courseWord}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {row.institution.status === 'active' ? (
                              <span className="font-semibold text-teal-700 dark:text-teal-400">
                                Active
                              </span>
                            ) : (
                              <span className="font-semibold text-rose-700 dark:text-rose-400">
                                Suspended
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedInstitutionId(row.institution.id);
                                  setActiveSection('faculty');
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                              >
                                Manage Console
                              </button>

                              <button
                                type="button"
                                onClick={() => openEditInstitution(row.institution)}
                                aria-label={`Edit ${row.institution.name}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Edit</span>
                              </button>

                              {row.institution.status === 'active' ? (
                                <button
                                  type="button"
                                  onClick={() => setSuspendInstTarget(row.institution)}
                                  className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-400 text-xs font-medium hover:bg-rose-50 dark:hover:bg-rose-950/40 whitespace-nowrap cursor-pointer"
                                >
                                  Suspend
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={suspendBusy}
                                  onClick={() =>
                                    void executeTenantStatusChange(row.institution, 'active')
                                  }
                                  className="px-2.5 py-1.5 rounded-lg border border-teal-300 dark:border-teal-800 text-teal-700 dark:text-teal-300 text-xs font-medium hover:bg-teal-50 dark:hover:bg-teal-950/40 whitespace-nowrap cursor-pointer"
                                >
                                  Reactivate
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeSection === 'audit' && workspace && !isReadOnlyDean && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    Institution Security &amp; Account Audit Log
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Immutable record of staff &amp; student provisioning, password resets, course
                    handovers, parent access, and GDPR actions.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                    <input
                      type="search"
                      aria-label="Search audit log"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="Search actor, target, or summary…"
                      className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs w-56"
                    />
                  </div>

                  <select
                    aria-label="Filter audit category"
                    value={auditCategoryFilter}
                    onChange={(e) =>
                      setAuditCategoryFilter(
                        e.target.value as
                          | 'all'
                          | 'staff'
                          | 'course'
                          | 'student'
                          | 'parent'
                          | 'institution'
                          | 'security'
                      )
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    <option value="all">All Actions</option>
                    <option value="staff">Staff &amp; Roles</option>
                    <option value="course">{term.coursePlural} &amp; Continuity</option>
                    <option value="student">Students &amp; GDPR</option>
                    <option value="parent">Parent / Guardian Access</option>
                    <option value="institution">Institution Settings</option>
                    <option value="security">Security Lockouts</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => void handleExportAuditCsv()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Timestamp</th>
                      <th className="px-4 py-3 font-semibold">Action</th>
                      <th className="px-4 py-3 font-semibold">Actor</th>
                      <th className="px-4 py-3 font-semibold">Target</th>
                      <th className="px-4 py-3 font-semibold">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredAuditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">
                          No administrative events match the current filter.
                        </td>
                      </tr>
                    ) : (
                      filteredAuditLogs.map((entry) => (
                        <tr key={entry.id}>
                          <td className="px-4 py-3 font-mono text-slate-500 whitespace-nowrap tabular-nums">
                            {new Date(entry.timestamp).toLocaleString()}
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] text-indigo-700 dark:text-indigo-300 whitespace-nowrap">
                            {entry.action}
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                            {entry.actorName}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300">
                            {entry.targetLabel}
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                            {entry.summary}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* PROVISION NEW TENANT MODAL */}
      <AccessibleModal
        isOpen={showTenantModal}
        onClose={() => setShowTenantModal(false)}
        title="Provision University / School Tenant"
        subtitle="Create an isolated institutional workspace for a university or K-12 school."
      >
        <form onSubmit={handleCreateTenant} className="space-y-3.5 text-xs sm:text-sm">
          {tenantError && (
            <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
              {tenantError}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="new-tenant-type"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Institution Type
              </label>
              <select
                id="new-tenant-type"
                value={tenantType}
                onChange={(e) => {
                  const next = e.target.value as InstitutionType;
                  setTenantType(next);
                  if (next === 'school') {
                    setTenantTermStructure('trimester_36w');
                    setTenantMinorPrivacy(true);
                    setTenantParentPortal(true);
                  } else {
                    setTenantTermStructure('semester_15w');
                    setTenantMinorPrivacy(false);
                    setTenantParentPortal(false);
                  }
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="university">University / Higher Education</option>
                <option value="school">School (K-12)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="new-tenant-term"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Term Structure
              </label>
              <select
                id="new-tenant-term"
                value={tenantTermStructure}
                onChange={(e) => setTenantTermStructure(e.target.value as AcademicTermStructure)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="semester_15w">Semesters (15–18 weeks)</option>
                <option value="trimester_36w">Trimesters (36 weeks)</option>
                <option value="quarter_36w">Quarters (36 weeks)</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="new-tenant-name"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
            >
              University / School Name
            </label>
            <input
              id="new-tenant-name"
              required
              value={tenantName}
              onChange={(e) => setTenantName(e.target.value)}
              placeholder={
                tenantType === 'school'
                  ? 'Collège Saint-Joseph'
                  : 'Lebanese American University'
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="new-tenant-code"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Short Code
              </label>
              <input
                id="new-tenant-code"
                required
                value={tenantShortCode}
                onChange={(e) => setTenantShortCode(e.target.value)}
                placeholder={tenantType === 'school' ? 'CSJ' : 'LAU'}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 uppercase font-mono"
              />
            </div>
            <div>
              <label
                htmlFor="new-tenant-domain"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Email Domain
              </label>
              <input
                id="new-tenant-domain"
                required
                value={tenantDomain}
                onChange={(e) => setTenantDomain(e.target.value)}
                placeholder={tenantType === 'school' ? 'csj.edu.lb' : 'lau.edu.lb'}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="new-tenant-country"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Country
              </label>
              <input
                id="new-tenant-country"
                required
                value={tenantCountry}
                onChange={(e) => setTenantCountry(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label
                htmlFor="new-tenant-year"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Academic Year
              </label>
              <input
                id="new-tenant-year"
                required
                value={tenantAcademicYear}
                onChange={(e) => setTenantAcademicYear(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="space-y-2 pt-1 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={tenantSsoGoogle}
                onChange={(e) => setTenantSsoGoogle(e.target.checked)}
                className="accent-indigo-600"
              />
              <span>Enable Institutional Google SSO for staff &amp; students</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={tenantParentPortal}
                onChange={(e) => setTenantParentPortal(e.target.checked)}
                className="accent-indigo-600"
              />
              <span>Enable Parent &amp; Guardian Read-Only Portal (/parent)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={tenantMinorPrivacy}
                onChange={(e) => setTenantMinorPrivacy(e.target.checked)}
                className="accent-indigo-600"
              />
              <span>Enforce Minor Privacy Mode (K-12 COPPA / GDPR-Kids safeguards)</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowTenantModal(false)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={tenantBusy}
              className="px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              {tenantBusy ? 'Provisioning…' : 'Create Tenant'}
            </button>
          </div>
        </form>
      </AccessibleModal>

      {/* EDIT INSTITUTION MODAL */}
      <AccessibleModal
        isOpen={Boolean(editInstTarget)}
        onClose={() => setEditInstTarget(null)}
        title={`Edit Institution — ${editInstTarget?.name || ''}`}
        subtitle="Configure terminology profile, term structure, Google SSO, and family portal policies."
      >
        <form onSubmit={handleSaveInstitutionEdit} className="space-y-3.5 text-xs sm:text-sm">
          {editInstError && (
            <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
              {editInstError}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-inst-type"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Institution Type
              </label>
              <select
                id="edit-inst-type"
                value={editInstType}
                onChange={(e) => setEditInstType(e.target.value as InstitutionType)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="university">University / Higher Education</option>
                <option value="school">School (K-12)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="edit-inst-term"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Academic Term Structure
              </label>
              <select
                id="edit-inst-term"
                value={editInstTerm}
                onChange={(e) => setEditInstTerm(e.target.value as AcademicTermStructure)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="semester_15w">Semesters (15–18 weeks)</option>
                <option value="trimester_36w">Trimesters (36 weeks)</option>
                <option value="quarter_36w">Quarters (36 weeks)</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="edit-inst-name"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
            >
              Institution Name
            </label>
            <input
              id="edit-inst-name"
              required
              value={editInstName}
              onChange={(e) => setEditInstName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-inst-code"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Short Code
              </label>
              <input
                id="edit-inst-code"
                required
                value={editInstShortCode}
                onChange={(e) => setEditInstShortCode(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 uppercase font-mono"
              />
            </div>
            <div>
              <label
                htmlFor="edit-inst-domain"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Email Domain
              </label>
              <input
                id="edit-inst-domain"
                required
                value={editInstDomain}
                onChange={(e) => setEditInstDomain(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-inst-country"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Country
              </label>
              <input
                id="edit-inst-country"
                required
                value={editInstCountry}
                onChange={(e) => setEditInstCountry(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label
                htmlFor="edit-inst-year"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Academic Year
              </label>
              <input
                id="edit-inst-year"
                required
                value={editInstAcademicYear}
                onChange={(e) => setEditInstAcademicYear(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="space-y-2 pt-1 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editInstSsoGoogle}
                onChange={(e) => setEditInstSsoGoogle(e.target.checked)}
                className="accent-indigo-600"
              />
              <span>Enable Institutional Google SSO for staff &amp; students</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editInstParentPortal}
                onChange={(e) => setEditInstParentPortal(e.target.checked)}
                className="accent-indigo-600"
              />
              <span>Enable Parent &amp; Guardian Read-Only Portal (/parent)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editInstMinorPrivacy}
                onChange={(e) => setEditInstMinorPrivacy(e.target.checked)}
                className="accent-indigo-600"
              />
              <span>Enforce Minor Privacy Mode (K-12 privacy safeguards)</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditInstTarget(null)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={editInstBusy}
              className="px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
            >
              {editInstBusy ? 'Saving…' : 'Save Settings'}
            </button>
          </div>
        </form>
      </AccessibleModal>

      {/* SUSPEND INSTITUTION CONFIRMATION MODAL */}
      <AccessibleModal
        isOpen={Boolean(suspendInstTarget)}
        onClose={() => setSuspendInstTarget(null)}
        maxWidthClass="max-w-md"
        icon={
          <div className="w-9 h-9 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
        }
        title={`Suspend Institution — ${suspendInstTarget?.name || ''}?`}
        subtitle={
          suspendInstTarget
            ? `${suspendInstTarget.shortCode} · ${suspendInstTarget.domain}`
            : undefined
        }
      >
        {suspendInstTarget && (
          <div className="space-y-4 text-xs sm:text-sm">
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Suspending <strong>{suspendInstTarget.name}</strong> immediately blocks login and API
              access for all educators, IT administrators, students, and linked guardians in this
              institution until reactivated by a Platform Administrator. Academic data is preserved.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSuspendInstTarget(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={suspendBusy}
                onClick={() =>
                  void executeTenantStatusChange(suspendInstTarget, 'suspended')
                }
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                {suspendBusy ? 'Suspending…' : 'Confirm Suspend Tenant'}
              </button>
            </div>
          </div>
        )}
      </AccessibleModal>
    </div>
  );
};
