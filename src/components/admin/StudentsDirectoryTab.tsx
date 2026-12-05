import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  HeartHandshake,
  KeyRound,
  PauseCircle,
  Pencil,
  PlayCircle,
  Search,
  ShieldAlert,
  UserPlus,
} from 'lucide-react';
import { getInstitutionTerminology } from '../../lib/institutionProfile';
import { generateReadableTempPassword } from '../../lib/rbacPolicy';
import type { InstitutionType, StudentLifecycleStatus } from '../../types/rbac';
import { AccessibleModal } from '../ui/AccessibleModal';
import { BulkProvisionModal } from './BulkProvisionModal';

export interface AdminStudentRow {
  userId: string;
  studentId: string;
  firstName: string;
  lastName: string;
  email?: string;
  gradeLevel?: string;
  homeroom?: string;
  guardianName?: string;
  guardianEmail?: string;
  hasParentPortalAccess?: boolean;
  anonymizedAt?: string | null;
  accountStatus: StudentLifecycleStatus;
  hasConfiguredPassword: boolean;
  mustChangePassword: boolean;
  enrolledCoursesCount: number;
}

interface StudentsDirectoryTabProps {
  institutionId: string;
  institutionName?: string;
  institutionType?: InstitutionType;
  students: AdminStudentRow[];
  getAuthHeaders: () => Promise<Record<string, string>>;
  onRefresh: () => Promise<void>;
  onIssuedCredential: (slip: {
    roleLabel: string;
    fullName: string;
    identifierLabel: string;
    identifierValue: string;
    temporaryPassword: string;
  }) => void;
}

type DirectoryStatusFilter =
  | 'all'
  | 'active'
  | 'no_password'
  | 'suspended'
  | 'graduated'
  | 'archived';

export const StudentsDirectoryTab: React.FC<StudentsDirectoryTabProps> = ({
  institutionId,
  institutionName = 'Institution',
  institutionType,
  students,
  getAuthHeaders,
  onRefresh,
  onIssuedCredential,
}) => {
  const term = useMemo(() => getInstitutionTerminology(institutionType), [institutionType]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<DirectoryStatusFilter>('all');
  const [pageSize, setPageSize] = useState<25 | 50>(25);
  const [currentPage, setCurrentPage] = useState(1);

  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Bulk Import Modal
  const [showBulkModal, setShowBulkModal] = useState(false);

  // Provision Student Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [gradeLevel, setGradeLevel] = useState('');
  const [homeroom, setHomeroom] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianEmail, setGuardianEmail] = useState('');
  const [tempPassword, setTempPassword] = useState(() => generateReadableTempPassword());

  // Edit Student Modal
  const [editTarget, setEditTarget] = useState<AdminStudentRow | null>(null);
  const [editStudentId, setEditStudentId] = useState('');
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editGradeLevel, setEditGradeLevel] = useState('');
  const [editHomeroom, setEditHomeroom] = useState('');
  const [editGuardianName, setEditGuardianName] = useState('');
  const [editGuardianEmail, setEditGuardianEmail] = useState('');
  const [editLifecycleStatus, setEditLifecycleStatus] = useState<StudentLifecycleStatus>('active');

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState<AdminStudentRow | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');

  // Issue Parent/Guardian Access Modal
  const [parentTarget, setParentTarget] = useState<AdminStudentRow | null>(null);
  const [parentFullName, setParentFullName] = useState('');
  const [parentEmail, setParentEmail] = useState('');
  const [parentRelationship, setParentRelationship] = useState('Parent / Guardian');

  // GDPR Erase Confirmation Modal
  const [gdprEraseTarget, setGdprEraseTarget] = useState<AdminStudentRow | null>(null);
  const [gdprConfirmInput, setGdprConfirmInput] = useState('');

  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter, pageSize]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students
      .filter((s) => {
        if (statusFilter === 'active') return s.accountStatus === 'active';
        if (statusFilter === 'no_password') {
          return s.accountStatus === 'active' && !s.hasConfiguredPassword;
        }
        if (statusFilter === 'suspended') return s.accountStatus === 'suspended';
        if (statusFilter === 'graduated') return s.accountStatus === 'graduated';
        if (statusFilter === 'archived') return s.accountStatus === 'archived';
        return true;
      })
      .filter((s) => {
        if (!q) return true;
        const full = `${s.firstName} ${s.lastName}`.toLowerCase();
        return (
          s.studentId.toLowerCase().includes(q) ||
          full.includes(q) ||
          (s.email || '').toLowerCase().includes(q) ||
          (s.gradeLevel || '').toLowerCase().includes(q) ||
          (s.homeroom || '').toLowerCase().includes(q)
        );
      });
  }, [students, statusFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pageStart = (safePage - 1) * pageSize;
  const paginatedRows = filtered.slice(pageStart, pageStart + pageSize);

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const headers = await getAuthHeaders();
      const pw = tempPassword.trim();
      const res = await fetch(`/api/admin/institutions/${institutionId}/students`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId: studentId.trim(),
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim() || undefined,
          gradeLevel: gradeLevel.trim() || undefined,
          homeroom: homeroom.trim() || undefined,
          guardianName: guardianName.trim() || undefined,
          guardianEmail: guardianEmail.trim() || undefined,
          temporaryPassword: pw,
          mustChangePassword: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Unable to provision student.');
      onIssuedCredential({
        roleLabel: 'Student Portal Account',
        fullName: `${firstName.trim()} ${lastName.trim()}`,
        identifierLabel: term.studentIdLabel,
        identifierValue: studentId.trim(),
        temporaryPassword: pw,
      });
      setShowCreateModal(false);
      setStudentId('');
      setFirstName('');
      setLastName('');
      setEmail('');
      setGradeLevel('');
      setHomeroom('');
      setGuardianName('');
      setGuardianEmail('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create student.');
    } finally {
      setBusy(false);
    }
  };

  const openEditStudent = (stu: AdminStudentRow) => {
    setError(null);
    setEditTarget(stu);
    setEditStudentId(stu.studentId);
    setEditFirstName(stu.firstName);
    setEditLastName(stu.lastName);
    setEditEmail(stu.email || '');
    setEditGradeLevel(stu.gradeLevel || '');
    setEditHomeroom(stu.homeroom || '');
    setEditGuardianName(stu.guardianName || '');
    setEditGuardianEmail(stu.guardianEmail || '');
    setEditLifecycleStatus(stu.accountStatus || 'active');
  };

  const handleEditStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setError(null);
    setBusy(true);
    try {
      const headers = await getAuthHeaders();
      const payload = {
        studentId: editStudentId.trim(),
        firstName: editFirstName.trim(),
        lastName: editLastName.trim(),
        email: editEmail.trim(),
        gradeLevel: editGradeLevel.trim(),
        homeroom: editHomeroom.trim(),
        guardianName: editGuardianName.trim(),
        guardianEmail: editGuardianEmail.trim(),
        accountStatus: editLifecycleStatus,
      };
      let res = await fetch(
        `/api/admin/institutions/${institutionId}/students/${editTarget.userId}`,
        {
          method: 'PATCH',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      if (res.status === 404) {
        res = await fetch(`/api/admin/students/${editTarget.userId}`, {
          method: 'PATCH',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update student record.');
      setEditTarget(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Student update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetStudentPw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setError(null);
    setBusy(true);
    try {
      const headers = await getAuthHeaders();
      const pw = resetPasswordValue.trim();
      const res = await fetch(
        `/api/admin/institutions/${institutionId}/students/${resetTarget.userId}/reset-password`,
        {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ temporaryPassword: pw, mustChangePassword: true }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Password reset failed.');
      onIssuedCredential({
        roleLabel: 'Student Portal Account',
        fullName: `${resetTarget.firstName} ${resetTarget.lastName}`,
        identifierLabel: term.studentIdLabel,
        identifierValue: resetTarget.studentId,
        temporaryPassword: pw,
      });
      setResetTarget(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleStudentStatus = async (stu: AdminStudentRow) => {
    setError(null);
    setBusy(true);
    try {
      const headers = await getAuthHeaders();
      const nextStatus: StudentLifecycleStatus =
        stu.accountStatus === 'active' ? 'suspended' : 'active';
      let res = await fetch(
        `/api/admin/institutions/${institutionId}/students/${stu.userId}`,
        {
          method: 'PATCH',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ accountStatus: nextStatus }),
        }
      );
      if (res.status === 404) {
        res = await fetch(`/api/admin/students/${stu.userId}`, {
          method: 'PATCH',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ accountStatus: nextStatus }),
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update student status.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update student status.');
    } finally {
      setBusy(false);
    }
  };

  const openParentModal = (stu: AdminStudentRow) => {
    setError(null);
    setParentTarget(stu);
    setParentFullName(stu.guardianName || `Guardian of ${stu.firstName} ${stu.lastName}`);
    setParentEmail(stu.guardianEmail || '');
    setParentRelationship('Parent / Guardian');
  };

  const handleIssueParentAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parentTarget) return;
    setError(null);
    setBusy(true);
    try {
      const headers = await getAuthHeaders();
      const payload = {
        fullName: parentFullName.trim(),
        email: parentEmail.trim() || undefined,
        relationship: parentRelationship.trim() || 'Parent / Guardian',
      };
      let res = await fetch(`/api/admin/students/${parentTarget.userId}/parent-access`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.status === 404) {
        res = await fetch(
          `/api/admin/institutions/${institutionId}/students/${parentTarget.userId}/parent-access`,
          {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }
        );
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not issue parent/guardian credentials.');

      const accessCodeId =
        data.accessCodeId || data.parent?.accessCodeId || data.guardian?.accessCodeId || '';
      const issuedPasscode =
        data.passcode || data.temporaryPasscode || data.temporaryPassword || '';

      onIssuedCredential({
        roleLabel: `Parent / Guardian Portal (${parentTarget.firstName} ${parentTarget.lastName})`,
        fullName: parentFullName.trim(),
        identifierLabel: 'Guardian Access Code',
        identifierValue: accessCodeId,
        temporaryPassword: issuedPasscode,
      });
      setParentTarget(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Parent access provisioning failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportGdprJson = async (stu: AdminStudentRow) => {
    setError(null);
    setBanner(null);
    try {
      const headers = await getAuthHeaders();
      let res = await fetch(`/api/admin/students/${stu.userId}/export-gdpr`, { headers });
      if (res.status === 404) {
        res = await fetch(
          `/api/admin/institutions/${institutionId}/students/${stu.userId}/export-gdpr`,
          { headers }
        );
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Unable to export student record.');

      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ConceptLens_Student_Data_Export_${stu.studentId}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setBanner(`Exported portable GDPR/FERPA JSON archive for ${stu.firstName} ${stu.lastName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'GDPR export failed.');
    }
  };

  const handleConfirmGdprErase = async () => {
    if (!gdprEraseTarget || gdprConfirmInput !== 'ERASE') return;
    setError(null);
    setBanner(null);
    setBusy(true);
    try {
      const headers = await getAuthHeaders();
      let res = await fetch(`/api/admin/students/${gdprEraseTarget.userId}/gdpr-erase`, {
        method: 'DELETE',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'ERASE' }),
      });
      if (res.status === 404) {
        res = await fetch(
          `/api/admin/institutions/${institutionId}/students/${gdprEraseTarget.userId}/gdpr-erase`,
          {
            method: 'DELETE',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({ confirm: 'ERASE' }),
          }
        );
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'GDPR anonymization failed.');
      setBanner(
        `Anonymized personal identifiers and revoked credentials for record ${gdprEraseTarget.studentId}.`
      );
      setGdprEraseTarget(null);
      setGdprConfirmInput('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'GDPR erase failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="search"
              aria-label="Search institution students"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${term.studentIdLabel}, name, grade, or email…`}
              className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm w-60 sm:w-64"
            />
          </div>

          <select
            aria-label="Filter student lifecycle status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as DirectoryStatusFilter)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          >
            <option value="all">All Students ({students.length})</option>
            <option value="active">Active</option>
            <option value="no_password">No Password Issued</option>
            <option value="suspended">Suspended</option>
            <option value="graduated">Graduated</option>
            <option value="archived">Archived / Anonymized</option>
          </select>

          <select
            aria-label="Rows per page"
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value) as 25 | 50)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          >
            <option value={25}>25 / page</option>
            <option value={50}>50 / page</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowBulkModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-teal-600" />
            <span>Bulk Import Students</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTempPassword(generateReadableTempPassword());
              setShowCreateModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Provision Student Credentials</span>
          </button>
        </div>
      </div>

      {banner && (
        <div className="rounded-xl border border-teal-200 dark:border-teal-900 bg-teal-50/70 dark:bg-teal-950/30 px-4 py-3 text-xs text-teal-900 dark:text-teal-200">
          {banner}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 font-semibold">{term.studentIdLabel}</th>
                <th className="px-4 py-3 font-semibold">Student &amp; Cohort</th>
                <th className="px-4 py-3 font-semibold">{term.coursePlural}</th>
                <th className="px-4 py-3 font-semibold">Portal &amp; Family Access</th>
                <th className="px-4 py-3 font-semibold text-right">IT &amp; Privacy Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">
                    No student records match the current filter.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((stu) => (
                  <tr
                    key={stu.userId}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                  >
                    <td className="px-4 py-3 font-mono text-xs">{stu.studentId}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {stu.firstName} {stu.lastName}
                      </div>
                      <div className="text-xs text-slate-500">
                        {[stu.email, stu.gradeLevel, stu.homeroom].filter(Boolean).join(' · ') ||
                          '—'}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums">
                      {stu.enrolledCoursesCount}
                    </td>
                    <td className="px-4 py-3 text-xs space-y-0.5">
                      <div>
                        {stu.accountStatus === 'suspended' ? (
                          <span className="font-semibold text-rose-700 dark:text-rose-400">
                            Suspended
                          </span>
                        ) : stu.accountStatus === 'graduated' ? (
                          <span className="font-semibold text-indigo-700 dark:text-indigo-400">
                            Graduated
                          </span>
                        ) : stu.accountStatus === 'archived' || stu.anonymizedAt ? (
                          <span className="font-semibold text-slate-500">
                            {stu.anonymizedAt ? 'Anonymized (GDPR)' : 'Archived'}
                          </span>
                        ) : stu.hasConfiguredPassword ? (
                          <span className="text-teal-700 dark:text-teal-400 font-medium">
                            Active{stu.mustChangePassword ? ' · Temp password' : ''}
                          </span>
                        ) : (
                          <span className="text-slate-500">Roster only (no password)</span>
                        )}
                      </div>
                      {stu.hasParentPortalAccess && (
                        <div className="text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                          Guardian portal linked
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => openEditStudent(stu)}
                          aria-label={`Edit ${stu.firstName} ${stu.lastName}`}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget(stu);
                            setResetPasswordValue(generateReadableTempPassword());
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>{stu.hasConfiguredPassword ? 'Reset PW' : 'Issue PW'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openParentModal(stu)}
                          aria-label={`Issue parent access for ${stu.firstName} ${stu.lastName}`}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 whitespace-nowrap cursor-pointer"
                        >
                          <HeartHandshake className="w-3.5 h-3.5" />
                          <span>Parent Access</span>
                        </button>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleToggleStudentStatus(stu)}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                        >
                          {stu.accountStatus === 'active' ? (
                            <>
                              <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
                              <span>Suspend</span>
                            </>
                          ) : (
                            <>
                              <PlayCircle className="w-3.5 h-3.5 text-teal-600" />
                              <span>Activate</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleExportGdprJson(stu)}
                          title="Export Student Data (GDPR / FERPA JSON)"
                          aria-label={`Export JSON data for ${stu.firstName} ${stu.lastName}`}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>JSON</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setGdprEraseTarget(stu);
                            setGdprConfirmInput('');
                          }}
                          title="GDPR Right to Erasure / Anonymize PII"
                          aria-label={`GDPR erase ${stu.firstName} ${stu.lastName}`}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 whitespace-nowrap cursor-pointer"
                        >
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>GDPR Erase</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Client Pagination Footer */}
        {filtered.length > 0 && (
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span>
              Showing{' '}
              <strong className="font-mono text-slate-900 dark:text-white">
                {pageStart + 1}–{Math.min(pageStart + pageSize, filtered.length)}
              </strong>{' '}
              of{' '}
              <strong className="font-mono text-slate-900 dark:text-white">
                {filtered.length}
              </strong>{' '}
              students
            </span>

            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
              <span className="font-mono">
                Page {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* BULK IMPORT STUDENTS MODAL */}
      <BulkProvisionModal
        isOpen={showBulkModal}
        onClose={() => setShowBulkModal(false)}
        entityType="students"
        institutionId={institutionId}
        institutionName={institutionName}
        institutionType={institutionType}
        getAuthHeaders={getAuthHeaders}
        onSuccess={onRefresh}
      />

      {/* CREATE STUDENT MODAL */}
      <AccessibleModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Provision Student Portal Account"
        subtitle={`Issue credentials for ${institutionName}`}
      >
        <form onSubmit={handleCreateStudent} className="space-y-3 text-xs sm:text-sm">
          <div>
            <label
              htmlFor="stu-prov-id"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
            >
              {term.studentIdLabel} (Leading Zeros Preserved)
            </label>
            <input
              id="stu-prov-id"
              required
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              placeholder="002026101"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="stu-prov-first"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                First Name
              </label>
              <input
                id="stu-prov-first"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label
                htmlFor="stu-prov-last"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Last Name
              </label>
              <input
                id="stu-prov-last"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="stu-prov-email"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Email (Optional)
              </label>
              <input
                id="stu-prov-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label
                htmlFor="stu-prov-grade"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Grade / Level
              </label>
              <input
                id="stu-prov-grade"
                value={gradeLevel}
                onChange={(e) => setGradeLevel(e.target.value)}
                placeholder={institutionType === 'school' ? 'Grade 8' : 'Year 2'}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label
                htmlFor="stu-prov-room"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Homeroom / Section
              </label>
              <input
                id="stu-prov-room"
                value={homeroom}
                onChange={(e) => setHomeroom(e.target.value)}
                placeholder={institutionType === 'school' ? '8B' : 'Section A'}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="stu-prov-gname"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Parent / Guardian Name (Optional)
              </label>
              <input
                id="stu-prov-gname"
                value={guardianName}
                onChange={(e) => setGuardianName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label
                htmlFor="stu-prov-gemail"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Guardian Email (Optional)
              </label>
              <input
                id="stu-prov-gemail"
                type="email"
                value={guardianEmail}
                onChange={(e) => setGuardianEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="stu-prov-pw"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
            >
              Temporary Password
            </label>
            <div className="flex items-center gap-2">
              <input
                id="stu-prov-pw"
                required
                minLength={8}
                value={tempPassword}
                onChange={(e) => setTempPassword(e.target.value)}
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => setTempPassword(generateReadableTempPassword())}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium whitespace-nowrap cursor-pointer"
              >
                Regenerate
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              {busy ? 'Saving…' : 'Issue Student Credentials'}
            </button>
          </div>
        </form>
      </AccessibleModal>

      {/* EDIT STUDENT MODAL */}
      <AccessibleModal
        isOpen={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit Student Record — ${editTarget ? `${editTarget.firstName} ${editTarget.lastName}` : ''}`}
        subtitle={editTarget ? `ID: ${editTarget.studentId}` : undefined}
      >
        <form onSubmit={handleEditStudentSubmit} className="space-y-3 text-xs sm:text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-stu-id"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                {term.studentIdLabel}
              </label>
              <input
                id="edit-stu-id"
                required
                value={editStudentId}
                onChange={(e) => setEditStudentId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>

            <div>
              <label
                htmlFor="edit-stu-status"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Lifecycle Status
              </label>
              <select
                id="edit-stu-status"
                value={editLifecycleStatus}
                onChange={(e) => setEditLifecycleStatus(e.target.value as StudentLifecycleStatus)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
                <option value="graduated">Graduated</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-stu-first"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                First Name
              </label>
              <input
                id="edit-stu-first"
                required
                value={editFirstName}
                onChange={(e) => setEditFirstName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label
                htmlFor="edit-stu-last"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Last Name
              </label>
              <input
                id="edit-stu-last"
                required
                value={editLastName}
                onChange={(e) => setEditLastName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="edit-stu-email"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Student Email
              </label>
              <input
                id="edit-stu-email"
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label
                htmlFor="edit-stu-grade"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Grade / Level
              </label>
              <input
                id="edit-stu-grade"
                value={editGradeLevel}
                onChange={(e) => setEditGradeLevel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label
                htmlFor="edit-stu-room"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Homeroom / Section
              </label>
              <input
                id="edit-stu-room"
                value={editHomeroom}
                onChange={(e) => setEditHomeroom(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-stu-gname"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Guardian Name
              </label>
              <input
                id="edit-stu-gname"
                value={editGuardianName}
                onChange={(e) => setEditGuardianName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label
                htmlFor="edit-stu-gemail"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Guardian Email
              </label>
              <input
                id="edit-stu-gemail"
                type="email"
                value={editGuardianEmail}
                onChange={(e) => setEditGuardianEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
            >
              {busy ? 'Saving…' : 'Save Student Record'}
            </button>
          </div>
        </form>
      </AccessibleModal>

      {/* RESET STUDENT PASSWORD MODAL */}
      <AccessibleModal
        isOpen={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        maxWidthClass="max-w-md"
        title="Issue Temporary Student Password"
        subtitle={
          resetTarget
            ? `${resetTarget.firstName} ${resetTarget.lastName} · ID ${resetTarget.studentId}`
            : undefined
        }
      >
        <form onSubmit={handleResetStudentPw} className="space-y-4">
          <div>
            <label
              htmlFor="stu-reset-pw"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
            >
              Temporary Password
            </label>
            <div className="flex items-center gap-2">
              <input
                id="stu-reset-pw"
                required
                minLength={8}
                value={resetPasswordValue}
                onChange={(e) => setResetPasswordValue(e.target.value)}
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => setResetPasswordValue(generateReadableTempPassword())}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium whitespace-nowrap cursor-pointer"
              >
                Regenerate
              </button>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setResetTarget(null)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              Save Temporary Password
            </button>
          </div>
        </form>
      </AccessibleModal>

      {/* ISSUE PARENT / GUARDIAN ACCESS MODAL */}
      <AccessibleModal
        isOpen={Boolean(parentTarget)}
        onClose={() => setParentTarget(null)}
        maxWidthClass="max-w-md"
        icon={<HeartHandshake className="w-5 h-5 text-amber-600" />}
        title="Issue Parent / Guardian Portal Access"
        subtitle={
          parentTarget
            ? `Read-only family access linked to ${parentTarget.firstName} ${parentTarget.lastName} (${parentTarget.studentId})`
            : undefined
        }
      >
        <form onSubmit={handleIssueParentAccess} className="space-y-3.5 text-xs sm:text-sm">
          <div>
            <label
              htmlFor="parent-prov-name"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
            >
              Parent / Guardian Full Name
            </label>
            <input
              id="parent-prov-name"
              required
              value={parentFullName}
              onChange={(e) => setParentFullName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="parent-prov-rel"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Relationship
              </label>
              <input
                id="parent-prov-rel"
                required
                value={parentRelationship}
                onChange={(e) => setParentRelationship(e.target.value)}
                placeholder="Mother / Father / Guardian"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label
                htmlFor="parent-prov-email"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Email (Optional)
              </label>
              <input
                id="parent-prov-email"
                type="email"
                value={parentEmail}
                onChange={(e) => setParentEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            Generates a Guardian Access Code (<span className="font-mono">PAR-…</span>) and one-time
            passcode for the <strong>/parent</strong> read-only portal.
          </p>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setParentTarget(null)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
            >
              {busy ? 'Issuing…' : 'Issue Guardian Credentials'}
            </button>
          </div>
        </form>
      </AccessibleModal>

      {/* GDPR ERASE / ANONYMIZE CONFIRMATION MODAL */}
      <AccessibleModal
        isOpen={Boolean(gdprEraseTarget)}
        onClose={() => {
          setGdprEraseTarget(null);
          setGdprConfirmInput('');
        }}
        maxWidthClass="max-w-md"
        icon={
          <div className="w-9 h-9 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
        }
        title="GDPR / FERPA Right to Erasure"
        subtitle={
          gdprEraseTarget
            ? `${gdprEraseTarget.firstName} ${gdprEraseTarget.lastName} (${gdprEraseTarget.studentId})`
            : undefined
        }
      >
        <div className="space-y-4 text-xs sm:text-sm">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            This action permanently scrubs personally identifiable information (name, email,
            guardian contact, item comments), revokes student and linked guardian login credentials,
            and marks the profile as anonymized while preserving de-identified aggregate cohort
            integrity.
          </p>

          <div>
            <label
              htmlFor="gdpr-erase-confirm"
              className="block text-xs font-semibold uppercase tracking-wide text-rose-700 dark:text-rose-400 mb-1"
            >
              Type ERASE to confirm permanent anonymization
            </label>
            <input
              id="gdpr-erase-confirm"
              value={gdprConfirmInput}
              onChange={(e) => setGdprConfirmInput(e.target.value)}
              placeholder="ERASE"
              className="w-full px-3 py-2 rounded-lg border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-950 font-mono text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setGdprEraseTarget(null);
                setGdprConfirmInput('');
              }}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || gdprConfirmInput !== 'ERASE'}
              onClick={() => void handleConfirmGdprErase()}
              className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              {busy ? 'Anonymizing…' : 'Confirm GDPR Erase'}
            </button>
          </div>
        </div>
      </AccessibleModal>
    </div>
  );
};
