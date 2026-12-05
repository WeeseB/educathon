import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  FileSpreadsheet,
  KeyRound,
  PauseCircle,
  Pencil,
  PlayCircle,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { getInstitutionTerminology } from '../../lib/institutionProfile';
import { generateReadableTempPassword } from '../../lib/rbacPolicy';
import type {
  AcademicTermStructure,
  InstitutionType,
  StaffAccountPublic,
  StaffRole,
} from '../../types/rbac';
import { AccessibleModal } from '../ui/AccessibleModal';
import { BulkProvisionModal } from './BulkProvisionModal';

export type StaffWithCourses = StaffAccountPublic & { ownedCoursesCount: number };

interface FacultyAndStaffTabProps {
  mode: 'professor' | 'institution_admin';
  institutionId: string;
  institutionName: string;
  institutionType?: InstitutionType;
  termStructure?: AcademicTermStructure;
  currentActorId: string;
  isPlatformAdmin: boolean;
  staffList: StaffWithCourses[];
  allProfessorsInInstitution: StaffWithCourses[];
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

export const FacultyAndStaffTab: React.FC<FacultyAndStaffTabProps> = ({
  mode,
  institutionId,
  institutionName,
  institutionType,
  termStructure,
  currentActorId,
  isPlatformAdmin,
  staffList,
  allProfessorsInInstitution,
  getAuthHeaders,
  onRefresh,
  onIssuedCredential,
}) => {
  const term = useMemo(
    () => getInstitutionTerminology(institutionType, termStructure),
    [institutionType, termStructure]
  );

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [subRoleFilter, setSubRoleFilter] = useState<'all' | 'professor' | 'academic_dean'>('all');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Bulk Import Modal
  const [showBulkModal, setShowBulkModal] = useState(false);

  // Create Staff Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createRole, setCreateRole] = useState<StaffRole>(
    mode === 'professor' ? 'professor' : 'institution_admin'
  );
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState('');
  const [tempPassword, setTempPassword] = useState(() => generateReadableTempPassword());
  const [mustChangePassword, setMustChangePassword] = useState(true);

  // Edit Staff Modal
  const [editTarget, setEditTarget] = useState<StaffWithCourses | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editDepartment, setEditDepartment] = useState('');

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState<StaffWithCourses | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');

  // Delete Staff Modal (with course continuity reassignment)
  const [deleteTarget, setDeleteTarget] = useState<StaffWithCourses | null>(null);
  const [courseHandlingMode, setCourseHandlingMode] = useState<'reassign' | 'unassign'>('reassign');
  const [replacementProfId, setReplacementProfId] = useState<string>('');

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staffList
      .filter((s) => {
        if (mode === 'institution_admin') return s.role === 'institution_admin';
        if (subRoleFilter === 'professor') return s.role === 'professor';
        if (subRoleFilter === 'academic_dean') return s.role === 'academic_dean';
        return s.role === 'professor' || s.role === 'academic_dean';
      })
      .filter((s) => (statusFilter === 'all' ? true : s.status === statusFilter))
      .filter((s) => {
        if (!q) return true;
        return (
          s.fullName.toLowerCase().includes(q) ||
          s.email.toLowerCase().includes(q) ||
          s.department.toLowerCase().includes(q) ||
          (s.title || '').toLowerCase().includes(q)
        );
      });
  }, [staffList, mode, subRoleFilter, statusFilter, search]);

  const replacementCandidates = useMemo(() => {
    if (!deleteTarget) return [];
    return allProfessorsInInstitution.filter(
      (p) =>
        (p.role === 'professor' || p.role === 'academic_dean') &&
        p.status === 'active' &&
        p.id !== deleteTarget.id
    );
  }, [allProfessorsInInstitution, deleteTarget]);

  const getRoleDisplayLabel = (role: StaffRole): string => {
    if (role === 'academic_dean') return term.leadershipRoleLabel;
    if (role === 'institution_admin') return 'Institution IT Administrator';
    if (role === 'platform_admin') return 'Platform Owner';
    return term.educatorSingular;
  };

  const openCreate = () => {
    setError(null);
    const defaultRole: StaffRole = mode === 'professor' ? 'professor' : 'institution_admin';
    setCreateRole(defaultRole);
    setFullName('');
    setEmail('');
    setTitle(
      defaultRole === 'professor'
        ? institutionType === 'school'
          ? 'Classroom Teacher'
          : 'Assistant Professor'
        : 'IT Systems Administrator'
    );
    setDepartment(defaultRole === 'professor' ? '' : 'Information Technology');
    setTempPassword(generateReadableTempPassword());
    setMustChangePassword(true);
    setShowCreateModal(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const headers = await getAuthHeaders();
      const pw = tempPassword.trim();
      const res = await fetch(`/api/admin/institutions/${institutionId}/staff`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: createRole,
          fullName: fullName.trim(),
          email: email.trim(),
          title: title.trim(),
          department: department.trim(),
          temporaryPassword: pw,
          mustChangePassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not create account.');
      onIssuedCredential({
        roleLabel: getRoleDisplayLabel(createRole),
        fullName: data.account?.fullName || fullName.trim(),
        identifierLabel: 'Institutional Email',
        identifierValue: data.account?.email || email.trim(),
        temporaryPassword: pw,
      });
      setShowCreateModal(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setBusy(false);
    }
  };

  const openEditModal = (staff: StaffWithCourses) => {
    setError(null);
    setEditTarget(staff);
    setEditFullName(staff.fullName);
    setEditTitle(staff.title || '');
    setEditDepartment(staff.department || '');
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setError(null);
    setBusy(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/admin/staff/${editTarget.id}`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: editFullName.trim(),
          title: editTitle.trim(),
          department: editDepartment.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update staff profile.');
      setEditTarget(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update staff profile.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleStatus = async (staff: StaffWithCourses) => {
    setError(null);
    setBusy(true);
    try {
      const headers = await getAuthHeaders();
      const nextStatus = staff.status === 'active' ? 'suspended' : 'active';
      const res = await fetch(`/api/admin/staff/${staff.id}`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update status.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setError(null);
    setBusy(true);
    try {
      const headers = await getAuthHeaders();
      const pw = resetPasswordValue.trim();
      const res = await fetch(`/api/admin/staff/${resetTarget.id}/reset-password`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ temporaryPassword: pw, mustChangePassword: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Password reset failed.');
      onIssuedCredential({
        roleLabel: getRoleDisplayLabel(resetTarget.role),
        fullName: resetTarget.fullName,
        identifierLabel: 'Institutional Email',
        identifierValue: resetTarget.email,
        temporaryPassword: pw,
      });
      setResetTarget(null);
      setResetPasswordValue('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setBusy(false);
    }
  };

  const openDeleteModal = (staff: StaffWithCourses) => {
    setError(null);
    setDeleteTarget(staff);
    const candidates = allProfessorsInInstitution.filter(
      (p) =>
        (p.role === 'professor' || p.role === 'academic_dean') &&
        p.status === 'active' &&
        p.id !== staff.id
    );
    if (candidates.length > 0) {
      setCourseHandlingMode('reassign');
      setReplacementProfId(candidates[0].id);
    } else {
      setCourseHandlingMode('unassign');
      setReplacementProfId('');
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setError(null);
    setBusy(true);
    try {
      const headers = await getAuthHeaders();
      const payload =
        deleteTarget.ownedCoursesCount > 0
          ? courseHandlingMode === 'reassign'
            ? { reassignCoursesToProfessorId: replacementProfId }
            : { allowUnassignedCourses: true }
          : {};
      const res = await fetch(`/api/admin/staff/${deleteTarget.id}`, {
        method: 'DELETE',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not delete account.');
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Account deletion failed.');
    } finally {
      setBusy(false);
    }
  };

  const sectionLabel =
    mode === 'professor'
      ? institutionType === 'school'
        ? 'Teachers & School Leadership'
        : 'Faculty & Academic Leadership'
      : 'IT Administrators';

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="search"
              aria-label={`Search ${sectionLabel}`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search name, email, or ${term.departmentOrSubjectLabel.toLowerCase()}…`}
              className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm w-60 sm:w-64"
            />
          </div>

          {mode === 'professor' && (
            <select
              aria-label="Filter educator role"
              value={subRoleFilter}
              onChange={(e) =>
                setSubRoleFilter(e.target.value as 'all' | 'professor' | 'academic_dean')
              }
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            >
              <option value="all">All Roles</option>
              <option value="professor">{term.educatorPlural}</option>
              <option value="academic_dean">{term.leadershipRoleLabel}</option>
            </select>
          )}

          <select
            aria-label="Filter account status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'suspended')}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="suspended">Suspended Only</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {mode === 'professor' && (
            <button
              type="button"
              onClick={() => setShowBulkModal(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-teal-600" />
              <span>Bulk Import Staff</span>
            </button>
          )}

          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>
              {mode === 'professor'
                ? `Provision ${term.educatorSingular} / Leader`
                : 'Add IT Administrator'}
            </span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Accounts Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 font-semibold">Name, Role &amp; Title</th>
                <th className="px-4 py-3 font-semibold">Institutional Email</th>
                <th className="px-4 py-3 font-semibold">{term.departmentOrSubjectLabel}</th>
                {mode === 'professor' && (
                  <th className="px-4 py-3 font-semibold">{term.coursePlural} Owned</th>
                )}
                <th className="px-4 py-3 font-semibold">Account Status</th>
                <th className="px-4 py-3 font-semibold text-right">IT Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={mode === 'professor' ? 6 : 5}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    {mode === 'professor'
                      ? `No ${sectionLabel.toLowerCase()} accounts provisioned for ${institutionName} yet.`
                      : 'No IT administrator accounts match the current filter.'}
                  </td>
                </tr>
              ) : (
                rows.map((staff) => {
                  const isSelf = staff.id === currentActorId;
                  const canDelete =
                    !isSelf &&
                    (staff.role === 'professor' ||
                      staff.role === 'academic_dean' ||
                      isPlatformAdmin);
                  return (
                    <tr
                      key={staff.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {staff.fullName}
                          </span>
                          {staff.role === 'academic_dean' && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                              {term.leadershipRoleLabel}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">
                          {staff.title || getRoleDisplayLabel(staff.role)}
                          {staff.mustChangePassword ? ' · Temporary password pending' : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                        {staff.email}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                        {staff.department || '—'}
                      </td>
                      {mode === 'professor' && (
                        <td className="px-4 py-3 font-mono text-xs tabular-nums">
                          {staff.ownedCoursesCount}
                        </td>
                      )}
                      <td className="px-4 py-3 text-xs">
                        {staff.status === 'active' ? (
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
                            onClick={() => openEditModal(staff)}
                            aria-label={`Edit ${staff.fullName}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setResetTarget(staff);
                              setResetPasswordValue(generateReadableTempPassword());
                            }}
                            aria-label={`Reset password for ${staff.fullName}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>Reset Password</span>
                          </button>

                          {!isSelf && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleStatus(staff)}
                              aria-label={`${
                                staff.status === 'active' ? 'Suspend' : 'Reactivate'
                              } ${staff.fullName}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                            >
                              {staff.status === 'active' ? (
                                <>
                                  <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
                                  <span>Suspend</span>
                                </>
                              ) : (
                                <>
                                  <PlayCircle className="w-3.5 h-3.5 text-teal-600" />
                                  <span>Reactivate</span>
                                </>
                              )}
                            </button>
                          )}

                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => openDeleteModal(staff)}
                              aria-label={`Delete ${staff.fullName}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 whitespace-nowrap cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* BULK IMPORT STAFF MODAL */}
      <BulkProvisionModal
        isOpen={showBulkModal}
        onClose={() => setShowBulkModal(false)}
        entityType="staff"
        institutionId={institutionId}
        institutionName={institutionName}
        institutionType={institutionType}
        getAuthHeaders={getAuthHeaders}
        onSuccess={onRefresh}
      />

      {/* CREATE STAFF MODAL */}
      <AccessibleModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title={
          mode === 'professor'
            ? `Provision ${term.educatorSingular} or Leadership Account`
            : 'Provision Institution IT Administrator'
        }
        subtitle={
          <span>
            Institution: <strong>{institutionName}</strong>
          </span>
        }
      >
        <form onSubmit={handleCreateSubmit} className="space-y-3.5 text-xs sm:text-sm">
          {mode === 'professor' && (
            <div>
              <label
                htmlFor="create-staff-role"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Account Role
              </label>
              <select
                id="create-staff-role"
                value={createRole}
                onChange={(e) => {
                  const nextRole = e.target.value as StaffRole;
                  setCreateRole(nextRole);
                  if (nextRole === 'academic_dean') {
                    setTitle(term.leadershipRoleLabel);
                  } else if (nextRole === 'institution_admin') {
                    setTitle('IT Systems Administrator');
                  } else {
                    setTitle(
                      institutionType === 'school' ? 'Classroom Teacher' : 'Assistant Professor'
                    );
                  }
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm font-medium"
              >
                <option value="professor">
                  {term.educatorSingular} (Manages {term.coursePlural.toLowerCase()}, exams &amp; grades)
                </option>
                <option value="academic_dean">
                  {term.leadershipRoleLabel} (Read-only institutional outcomes &amp; compliance)
                </option>
                <option value="institution_admin">
                  Institution IT Administrator (Full account &amp; directory management)
                </option>
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="create-staff-name"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Full Name
              </label>
              <input
                id="create-staff-name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={
                  institutionType === 'school' ? 'Nadine Mansour' : 'Dr. Maya Haddad'
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label
                htmlFor="create-staff-email"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Institutional Email
              </label>
              <input
                id="create-staff-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="educator@institution.edu"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="create-staff-title"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Role Title / Label
              </label>
              <input
                id="create-staff-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  institutionType === 'school' ? 'Mathematics Teacher' : 'Associate Professor'
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label
                htmlFor="create-staff-dept"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                {term.departmentOrSubjectLabel}
              </label>
              <input
                id="create-staff-dept"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder={
                  mode === 'professor'
                    ? institutionType === 'school'
                      ? 'Middle School Sciences'
                      : 'Faculty of Business & Economics'
                    : 'IT Services'
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="create-staff-pw"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
            >
              Initial Temporary Password
            </label>
            <div className="flex items-center gap-2">
              <input
                id="create-staff-pw"
                required
                minLength={8}
                value={tempPassword}
                onChange={(e) => setTempPassword(e.target.value)}
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => setTempPassword(generateReadableTempPassword())}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                Regenerate
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={mustChangePassword}
              onChange={(e) => setMustChangePassword(e.target.checked)}
              className="accent-indigo-600"
            />
            <span>Require user to set a personal password on first sign-in</span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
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
              className="px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {busy ? 'Creating…' : 'Create Account'}
            </button>
          </div>
        </form>
      </AccessibleModal>

      {/* EDIT STAFF MODAL */}
      <AccessibleModal
        isOpen={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit Staff Profile — ${editTarget?.fullName || ''}`}
        subtitle={editTarget?.email}
      >
        <form onSubmit={handleEditSubmit} className="space-y-3.5 text-xs sm:text-sm">
          <div>
            <label
              htmlFor="edit-staff-name"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
            >
              Full Name
            </label>
            <input
              id="edit-staff-name"
              required
              value={editFullName}
              onChange={(e) => setEditFullName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-staff-title"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Role Title / Label
              </label>
              <input
                id="edit-staff-title"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label
                htmlFor="edit-staff-dept"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                {term.departmentOrSubjectLabel}
              </label>
              <input
                id="edit-staff-dept"
                value={editDepartment}
                onChange={(e) => setEditDepartment(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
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
              className="px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </form>
      </AccessibleModal>

      {/* RESET PASSWORD MODAL */}
      <AccessibleModal
        isOpen={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        maxWidthClass="max-w-md"
        title="Reset Temporary Password"
        subtitle={resetTarget ? `${resetTarget.fullName} (${resetTarget.email})` : undefined}
      >
        <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="reset-staff-pw"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
            >
              New Temporary Password
            </label>
            <div className="flex items-center gap-2">
              <input
                id="reset-staff-pw"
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
            <p className="mt-1.5 text-xs text-slate-500">
              Resetting the password immediately revokes any active sessions for this user and
              requires a password update on next login.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2">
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
              className="px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {busy ? 'Issuing…' : 'Issue Temporary Password'}
            </button>
          </div>
        </form>
      </AccessibleModal>

      {/* DELETE STAFF MODAL WITH COURSE CONTINUITY REASSIGNMENT */}
      <AccessibleModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        icon={
          <div className="w-9 h-9 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
        }
        title={`Delete Account — ${deleteTarget?.fullName || ''}`}
        subtitle={
          deleteTarget
            ? `${deleteTarget.email} · Immediate credential & session revocation`
            : undefined
        }
      >
        {deleteTarget && (
          <div className="space-y-4">
            {deleteTarget.ownedCoursesCount > 0 ? (
              <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-3 text-xs">
                <p className="font-semibold text-amber-950 dark:text-amber-200">
                  {term.courseSingular} Continuity Protection: {deleteTarget.fullName} owns{' '}
                  {deleteTarget.ownedCoursesCount} {term.coursePlural.toLowerCase()}.
                </p>
                <p className="text-amber-900 dark:text-amber-300">
                  {term.syllabusLabel}s, exam alignments, student rosters, and grades are never
                  deleted when an educator departs. Choose how to transfer their{' '}
                  {term.coursePlural.toLowerCase()}:
                </p>

                <div className="space-y-2 pt-1">
                  {replacementCandidates.length > 0 && (
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="courseHandling"
                        checked={courseHandlingMode === 'reassign'}
                        onChange={() => setCourseHandlingMode('reassign')}
                        className="mt-0.5 accent-indigo-600"
                      />
                      <div className="flex-1 space-y-1.5">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          Reassign all {deleteTarget.ownedCoursesCount}{' '}
                          {term.coursePlural.toLowerCase()} to a replacement{' '}
                          {term.educatorSingular.toLowerCase()}
                        </span>
                        {courseHandlingMode === 'reassign' && (
                          <select
                            aria-label={`Replacement ${term.educatorSingular.toLowerCase()}`}
                            value={replacementProfId}
                            onChange={(e) => setReplacementProfId(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-white"
                          >
                            {replacementCandidates.map((cand) => (
                              <option key={cand.id} value={cand.id}>
                                {cand.fullName} ({cand.email})
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </label>
                  )}

                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="courseHandling"
                      checked={courseHandlingMode === 'unassign'}
                      onChange={() => setCourseHandlingMode('unassign')}
                      className="mt-0.5 accent-indigo-600"
                    />
                    <span className="text-slate-800 dark:text-slate-200">
                      Place {term.coursePlural.toLowerCase()} in{' '}
                      <strong>Unassigned IT Custody</strong> until a replacement{' '}
                      {term.educatorSingular.toLowerCase()} is assigned
                    </span>
                  </label>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                This account owns 0 {term.coursePlural.toLowerCase()}. Deleting it permanently
                removes login access for <strong>{deleteTarget.email}</strong>.
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  busy ||
                  (deleteTarget.ownedCoursesCount > 0 &&
                    courseHandlingMode === 'reassign' &&
                    !replacementProfId)
                }
                onClick={() => void handleDeleteConfirm()}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {busy ? 'Deleting…' : 'Confirm Delete Account'}
              </button>
            </div>
          </div>
        )}
      </AccessibleModal>
    </div>
  );
};
