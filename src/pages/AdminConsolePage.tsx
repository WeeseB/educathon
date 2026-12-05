import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRightLeft,
  Building2,
  Check,
  Copy,
  FileText,
  GraduationCap,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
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
import {
  StudentsDirectoryTab,
  type AdminStudentRow,
} from '../components/admin/StudentsDirectoryTab';
import {
  StaffPasswordChangeCard,
  StaffSignInCard,
} from '../components/auth/StaffAuthCards';
import { useApp } from '../context/AppContext';
import { validatePasswordStrength } from '../lib/rbacPolicy';
import type { AdminAuditEntry, InstitutionRecord } from '../types/rbac';

type AdminSection =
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

export const AdminConsolePage: React.FC = () => {
  const {
    authReady,
    staffIdentity,
    isStaffAuthenticated,
    isAdminAuthenticated,
    isPlatformAdmin,
    isStudentAuthenticated,
    studentIdentity,
    claimBootstrapAdmin,
    signInWithGoogle,
    signInWithPasscode,
    signOutAll,
    signOutStudent,
    getStaffAuthHeaders,
    authError,
    clearAuthError,
  } = useApp();

  // Bootstrap status for unauthenticated state
  const [bootLoading, setBootLoading] = useState(true);
  const [bootstrapRequired, setBootstrapRequired] = useState(false);
  const [hasPlatformPasscodeEnv, setHasPlatformPasscodeEnv] = useState(false);

  // First-run setup form state
  const [setupFullName, setSetupFullName] = useState('');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [setupInstitutionName, setSetupInstitutionName] = useState('');
  const [setupShortCode, setSetupShortCode] = useState('');
  const [setupDomain, setSetupDomain] = useState('');
  const [setupCountry, setSetupCountry] = useState('Lebanon');
  const [setupError, setSetupError] = useState<string | null>(null);
  const [setupBusy, setSetupBusy] = useState(false);

  // Optional Server Passcode disclosure when PLATFORM_ADMIN_PASSCODE is configured
  const [showPasscodeForm, setShowPasscodeForm] = useState(false);
  const [passcodeValue, setPasscodeValue] = useState('');
  const [passcodeBusy, setPasscodeBusy] = useState(false);
  const [passcodeError, setPasscodeError] = useState<string | null>(null);

  // Authenticated Admin Console state
  const [activeSection, setActiveSection] = useState<AdminSection>('faculty');
  const [institutionsList, setInstitutionsList] = useState<AccessibleInstitutionSummary[]>([]);
  const [selectedInstitutionId, setSelectedInstitutionId] = useState<string>('');
  const [workspace, setWorkspace] = useState<WorkspacePayload | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  // Issued One-Time Credential Slip
  const [issuedSlip, setIssuedSlip] = useState<IssuedCredentialSlip | null>(null);
  const [copiedSlip, setCopiedSlip] = useState(false);

  // New University Tenant Modal (Platform Admin only)
  const [showTenantModal, setShowTenantModal] = useState(false);
  const [tenantName, setTenantName] = useState('');
  const [tenantShortCode, setTenantShortCode] = useState('');
  const [tenantDomain, setTenantDomain] = useState('');
  const [tenantCountry, setTenantCountry] = useState('Lebanon');
  const [tenantAcademicYear, setTenantAcademicYear] = useState('2026–2027');
  const [tenantBusy, setTenantBusy] = useState(false);
  const [tenantError, setTenantError] = useState<string | null>(null);

  const loadBootstrapStatus = useCallback(async () => {
    setBootLoading(true);
    try {
      const res = await fetch('/api/admin/bootstrap-status');
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setBootstrapRequired(Boolean(data.bootstrapRequired));
        setHasPlatformPasscodeEnv(Boolean(data.hasPlatformPasscodeEnv));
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
        : items[0]?.institution.id || '';

    if (preferredId && preferredId !== selectedInstitutionId) {
      setSelectedInstitutionId(preferredId);
    }
    return preferredId;
  }, [getStaffAuthHeaders, selectedInstitutionId, staffIdentity?.institutionId]);

  const loadWorkspace = useCallback(
    async (instId?: string) => {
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
    [getStaffAuthHeaders, selectedInstitutionId]
  );

  const refreshAll = useCallback(async () => {
    try {
      const targetId = await loadInstitutions();
      if (targetId) {
        await loadWorkspace(targetId);
      }
    } catch (err) {
      setWorkspaceError(
        err instanceof Error ? err.message : 'Unable to refresh IT console.'
      );
    }
  }, [loadInstitutions, loadWorkspace]);

  useEffect(() => {
    if (isAdminAuthenticated && !staffIdentity?.mustChangePassword) {
      void refreshAll();
    }
  }, [isAdminAuthenticated, staffIdentity?.mustChangePassword]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (
      isAdminAuthenticated &&
      !staffIdentity?.mustChangePassword &&
      selectedInstitutionId
    ) {
      void loadWorkspace(selectedInstitutionId);
    }
  }, [selectedInstitutionId, isAdminAuthenticated, staffIdentity?.mustChangePassword, loadWorkspace]);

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

  const handleToggleTenantStatus = async (inst: InstitutionRecord) => {
    try {
      const headers = await getStaffAuthHeaders();
      const nextStatus = inst.status === 'active' ? 'suspended' : 'active';
      const res = await fetch(`/api/admin/institutions/${inst.id}`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update tenant status.');
      await refreshAll();
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'Could not update tenant status.');
    }
  };

  const copyCredentialSlip = async () => {
    if (!issuedSlip) return;
    const text = [
      `ConceptLens — ${issuedSlip.roleLabel}`,
      `Name: ${issuedSlip.fullName}`,
      `${issuedSlip.identifierLabel}: ${issuedSlip.identifierValue}`,
      `Temporary Password: ${issuedSlip.temporaryPassword}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSlip(true);
      window.setTimeout(() => setCopiedSlip(false), 2500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const metrics = useMemo(() => {
    const staff = workspace?.staff || [];
    const activeProfs = staff.filter(
      (s) => s.role === 'professor' && s.status === 'active'
    ).length;
    const totalProfs = staff.filter((s) => s.role === 'professor').length;
    const itAdmins = staff.filter(
      (s) => s.role === 'institution_admin' && s.status === 'active'
    ).length;
    const coursesCount = workspace?.courses.length || 0;
    const unassignedCourses = (workspace?.courses || []).filter(
      (c) => c.ownerStatus !== 'active'
    ).length;
    const studentsCount = workspace?.students.length || 0;
    return {
      activeProfs,
      totalProfs,
      itAdmins,
      coursesCount,
      unassignedCourses,
      studentsCount,
    };
  }, [workspace]);

  // =========================================================================
  // LOADING STATE
  // =========================================================================
  if (!authReady || (!isStaffAuthenticated && bootLoading)) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
        <TopNav />
        <main className="max-w-lg mx-auto px-4 py-20 text-center">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Verifying IT console session…
          </p>
        </main>
      </div>
    );
  }

  // =========================================================================
  // GATE 1: AUTHENTICATED AS NON-ADMIN (PROFESSOR OR STUDENT) -> 403 RESTRICTED
  // =========================================================================
  if (
    (isStaffAuthenticated && !isAdminAuthenticated) ||
    (!isStaffAuthenticated && isStudentAuthenticated)
  ) {
    const currentLabel = staffIdentity
      ? `${staffIdentity.fullName} (${staffIdentity.email} · Professor)`
      : studentIdentity
      ? `${studentIdentity.firstName} ${studentIdentity.lastName} (ID ${studentIdentity.studentId} · Student)`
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
                Institution IT Department Only
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                You are currently signed in as <strong>{currentLabel}</strong>. Faculty, doctor, and
                student accounts do not have permission to view or manage institutional credentials.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              {staffIdentity ? (
                <Link
                  to="/professor"
                  className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Return to Professor Portal
                </Link>
              ) : (
                <Link
                  to="/student"
                  className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Return to Student Portal
                </Link>
              )}
              <button
                type="button"
                onClick={() => {
                  if (staffIdentity) {
                    void signOutAll();
                  } else {
                    signOutStudent();
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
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
  // GATE 2: FIRST-RUN PLATFORM & UNIVERSITY SETUP (ONE-TIME BOOTSTRAP)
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
              Initialize Platform Owner &amp; First University
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Claim the primary Platform Administrator account and register your first university or
              school tenant. Once completed, this setup form locks permanently.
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
                    placeholder="admin@conceptlens.edu"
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
                  <input
                    id="boot-admin-pw"
                    type="password"
                    required
                    minLength={8}
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                    placeholder="8+ chars, letters & numbers"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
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
                    type="password"
                    required
                    minLength={8}
                    value={setupConfirmPassword}
                    onChange={(e) => setSetupConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3.5">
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
                    placeholder="American University / Université Saint-Joseph"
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
                      placeholder="USJ"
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
                      placeholder="usj.edu.lb"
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
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={setupBusy}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 dark:hover:bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {setupBusy
                    ? 'Initializing Platform…'
                    : 'Complete Initial Setup & Open IT Console'}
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
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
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
  // GATE 3: UNAUTHENTICATED IT ADMIN SIGN-IN
  // =========================================================================
  if (!isStaffAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
        <TopNav />
        <main className="max-w-md mx-auto px-4 py-12 space-y-4">
          <StaffSignInCard
            badgeText="Restricted IT Console"
            heading="Institution IT & Platform Administration"
            description="Sign in with your Institution IT Administrator or Platform Owner credentials to provision faculty, manage turnover, and control student access."
          />

          {hasPlatformPasscodeEnv && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <button
                type="button"
                aria-expanded={showPasscodeForm}
                onClick={() => setShowPasscodeForm((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200"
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
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 dark:bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap"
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
  // GATE 4: MANDATORY TEMPORARY PASSWORD CHANGE FOR NEW IT ADMIN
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
  // AUTHENTICATED INSTITUTION IT ADMIN & PLATFORM OWNER CONSOLE
  // =========================================================================
  const activeInstitution = workspace?.institution;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <TopNav />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col lg:flex-row gap-6">
        {/* LEFT SIDEBAR */}
        <aside className="w-full lg:w-64 shrink-0 space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                {isPlatformAdmin ? 'Platform Owner Console' : 'Institution IT Console'}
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
            aria-label="IT Admin sections"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 space-y-1"
          >
            <button
              type="button"
              onClick={() => setActiveSection('faculty')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                activeSection === 'faculty'
                  ? 'bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Users className="w-4 h-4" />
                <span>Faculty &amp; Doctors</span>
              </span>
              <span className="font-mono tabular-nums text-[11px] opacity-80">
                {metrics.totalProfs}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection('courses')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                activeSection === 'courses'
                  ? 'bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4" />
                <span>Courses &amp; Continuity</span>
              </span>
              <span className="font-mono tabular-nums text-[11px] opacity-80">
                {metrics.coursesCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection('students')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                activeSection === 'students'
                  ? 'bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <GraduationCap className="w-4 h-4" />
                <span>Student Directory</span>
              </span>
              <span className="font-mono tabular-nums text-[11px] opacity-80">
                {metrics.studentsCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection('it_admins')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                activeSection === 'it_admins'
                  ? 'bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <UserCheck className="w-4 h-4" />
                <span>IT Administrators</span>
              </span>
              <span className="font-mono tabular-nums text-[11px] opacity-80">
                {metrics.itAdmins}
              </span>
            </button>

            {isPlatformAdmin && (
              <button
                type="button"
                onClick={() => setActiveSection('institutions')}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  activeSection === 'institutions'
                    ? 'bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <Building2 className="w-4 h-4" />
                  <span>University Tenants</span>
                </span>
                <span className="font-mono tabular-nums text-[11px] opacity-80">
                  {institutionsList.length}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveSection('audit')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                activeSection === 'audit'
                  ? 'bg-indigo-50 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <FileText className="w-4 h-4" />
                <span>Security Audit Log</span>
              </span>
            </button>
          </nav>

          <button
            type="button"
            onClick={() => void signOutAll()}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out of IT Console</span>
          </button>
        </aside>

        {/* MAIN ADMIN WORKSPACE */}
        <main className="flex-1 min-w-0 space-y-5">
          {/* Page Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                {activeInstitution ? activeInstitution.name : 'Institution IT Administration'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {activeInstitution
                  ? `${activeInstitution.domain} · ${activeInstitution.country} · Academic Year ${activeInstitution.academicYear}`
                  : 'Manage faculty credentials, high-turnover course handovers, and student accounts.'}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isPlatformAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setTenantError(null);
                    setShowTenantModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New University Tenant</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void refreshAll()}
                disabled={loadingWorkspace}
                aria-label="Refresh IT workspace"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap"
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
                    {issuedSlip.roleLabel}). Passwords are stored hashed and cannot be viewed again.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIssuedSlip(null)}
                  aria-label="Dismiss credential slip"
                  className="p-1 text-teal-700 dark:text-teal-300 hover:opacity-75"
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
                    Temporary Password
                  </span>
                  <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-300">
                    {issuedSlip.temporaryPassword}
                  </span>
                </div>
                <div className="flex items-center sm:justify-end">
                  <button
                    type="button"
                    onClick={() => void copyCredentialSlip()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap"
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

          {/* KPI SUMMARY STRIP */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3.5">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Active Faculty &amp; Doctors
              </div>
              <div className="mt-1 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {metrics.activeProfs}
              </div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">
                {metrics.totalProfs} total provisioned
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Managed Courses
              </div>
              <div className="mt-1 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {metrics.coursesCount}
              </div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">
                {metrics.unassignedCourses > 0
                  ? `${metrics.unassignedCourses} awaiting reassignment`
                  : 'All assigned to active faculty'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Student Directory
              </div>
              <div className="mt-1 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {metrics.studentsCount}
              </div>
              <div className="mt-1 text-xs text-slate-500">University ID accounts</div>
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

          {/* SECTION VIEWS */}
          {activeSection === 'faculty' && workspace && (
            <FacultyAndStaffTab
              mode="professor"
              institutionId={workspace.institution.id}
              institutionName={workspace.institution.name}
              currentActorId={staffIdentity?.id || ''}
              isPlatformAdmin={isPlatformAdmin}
              staffList={workspace.staff}
              allProfessorsInInstitution={workspace.staff}
              getAuthHeaders={getStaffAuthHeaders}
              onRefresh={refreshAll}
              onIssuedCredential={(slip) => setIssuedSlip(slip)}
            />
          )}

          {activeSection === 'it_admins' && workspace && (
            <FacultyAndStaffTab
              mode="institution_admin"
              institutionId={workspace.institution.id}
              institutionName={workspace.institution.name}
              currentActorId={staffIdentity?.id || ''}
              isPlatformAdmin={isPlatformAdmin}
              staffList={workspace.staff}
              allProfessorsInInstitution={workspace.staff}
              getAuthHeaders={getStaffAuthHeaders}
              onRefresh={refreshAll}
              onIssuedCredential={(slip) => setIssuedSlip(slip)}
            />
          )}

          {activeSection === 'courses' && workspace && (
            <CoursesContinuityTab
              courses={workspace.courses}
              professors={workspace.staff}
              getAuthHeaders={getStaffAuthHeaders}
              onRefresh={refreshAll}
            />
          )}

          {activeSection === 'students' && workspace && (
            <StudentsDirectoryTab
              institutionId={workspace.institution.id}
              students={workspace.students}
              getAuthHeaders={getStaffAuthHeaders}
              onRefresh={refreshAll}
              onIssuedCredential={(slip) => setIssuedSlip(slip)}
            />
          )}

          {activeSection === 'institutions' && isPlatformAdmin && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    University &amp; School Tenants
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Each institution has isolated courses, students, and IT department administrators.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTenantError(null);
                    setShowTenantModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap"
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
                      <th className="px-4 py-3 font-semibold">Domain &amp; Country</th>
                      <th className="px-4 py-3 font-semibold">IT Admins</th>
                      <th className="px-4 py-3 font-semibold">Faculty / Courses</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {institutionsList.map((row) => (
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
                            Academic Year {row.institution.academicYear}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                          <span className="font-mono">{row.institution.domain}</span> ·{' '}
                          {row.institution.country}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums">
                          {row.itAdminCount}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums">
                          {row.professorCount} faculty · {row.courseCount} courses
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
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedInstitutionId(row.institution.id);
                                setActiveSection('faculty');
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                            >
                              Manage IT Console
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleTenantStatus(row.institution)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                            >
                              {row.institution.status === 'active' ? 'Suspend' : 'Reactivate'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeSection === 'audit' && workspace && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800">
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Institution Security &amp; Account Audit Log
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Immutable record of faculty account creations, deletions, password resets, and
                  course handovers.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Timestamp</th>
                      <th className="px-4 py-3 font-semibold">Actor</th>
                      <th className="px-4 py-3 font-semibold">Target</th>
                      <th className="px-4 py-3 font-semibold">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {workspace.auditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-10 text-center text-sm text-slate-500">
                          No administrative events recorded for this institution yet.
                        </td>
                      </tr>
                    ) : (
                      workspace.auditLogs.map((entry) => (
                        <tr key={entry.id}>
                          <td className="px-4 py-3 font-mono text-slate-500 whitespace-nowrap tabular-nums">
                            {new Date(entry.timestamp).toLocaleString()}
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

      {/* PROVISION NEW UNIVERSITY TENANT MODAL */}
      {showTenantModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Provision University or School Tenant"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-lg space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Provision University / School Tenant
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Create an isolated institutional workspace for a client university or school.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTenantModal(false)}
                aria-label="Close modal"
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {tenantError && (
              <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                {tenantError}
              </p>
            )}

            <form onSubmit={handleCreateTenant} className="space-y-3.5 text-xs sm:text-sm">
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
                  placeholder="Lebanese American University"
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
                    placeholder="LAU"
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
                    placeholder="lau.edu.lb"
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

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTenantModal(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={tenantBusy}
                  className="px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap"
                >
                  {tenantBusy ? 'Provisioning…' : 'Create Tenant'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
