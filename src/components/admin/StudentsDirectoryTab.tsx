import React, { useState } from 'react';
import { KeyRound, PauseCircle, PlayCircle, Search, UserPlus, X } from 'lucide-react';
import { generateReadableTempPassword } from '../../lib/rbacPolicy';

export interface AdminStudentRow {
  userId: string;
  studentId: string;
  firstName: string;
  lastName: string;
  email?: string;
  accountStatus: 'active' | 'suspended';
  hasConfiguredPassword: boolean;
  mustChangePassword: boolean;
  enrolledCoursesCount: number;
}

interface StudentsDirectoryTabProps {
  institutionId: string;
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

export const StudentsDirectoryTab: React.FC<StudentsDirectoryTabProps> = ({
  institutionId,
  students,
  getAuthHeaders,
  onRefresh,
  onIssuedCredential,
}) => {
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Provision Student Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [tempPassword, setTempPassword] = useState(() => generateReadableTempPassword());

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState<AdminStudentRow | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');

  const filtered = students.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const full = `${s.firstName} ${s.lastName}`.toLowerCase();
    return (
      s.studentId.toLowerCase().includes(q) ||
      full.includes(q) ||
      (s.email || '').toLowerCase().includes(q)
    );
  });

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
          temporaryPassword: pw,
          mustChangePassword: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Unable to provision student.');
      onIssuedCredential({
        roleLabel: 'Student Portal Account',
        fullName: `${firstName.trim()} ${lastName.trim()}`,
        identifierLabel: 'Student ID',
        identifierValue: studentId.trim(),
        temporaryPassword: pw,
      });
      setShowCreateModal(false);
      setStudentId('');
      setFirstName('');
      setLastName('');
      setEmail('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create student.');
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
        identifierLabel: 'Student ID',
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
      const nextStatus = stu.accountStatus === 'active' ? 'suspended' : 'active';
      const res = await fetch(
        `/api/admin/institutions/${institutionId}/students/${stu.userId}`,
        {
          method: 'PATCH',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ accountStatus: nextStatus }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update student status.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update student status.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="search"
            aria-label="Search institution students"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Student ID, name, or email..."
            className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm w-64"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            setTempPassword(generateReadableTempPassword());
            setShowCreateModal(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          <span>Provision Student Credentials</span>
        </button>
      </div>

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
                <th className="px-4 py-3 font-semibold">Student ID</th>
                <th className="px-4 py-3 font-semibold">Student Name</th>
                <th className="px-4 py-3 font-semibold">Active Courses</th>
                <th className="px-4 py-3 font-semibold">Portal Credentials</th>
                <th className="px-4 py-3 font-semibold text-right">IT Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">
                    No student records in this institution yet.
                  </td>
                </tr>
              ) : (
                filtered.map((stu) => (
                  <tr key={stu.userId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3 font-mono text-xs">{stu.studentId}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {stu.firstName} {stu.lastName}
                      </div>
                      {stu.email && <div className="text-xs text-slate-500">{stu.email}</div>}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums">
                      {stu.enrolledCoursesCount}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {stu.accountStatus === 'suspended' ? (
                        <span className="font-semibold text-rose-700 dark:text-rose-400">
                          Suspended
                        </span>
                      ) : stu.hasConfiguredPassword ? (
                        <span className="text-teal-700 dark:text-teal-400 font-medium">
                          Active{stu.mustChangePassword ? ' · Temp password' : ''}
                        </span>
                      ) : (
                        <span className="text-slate-500">Roster only (no password issued)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget(stu);
                            setResetPasswordValue(generateReadableTempPassword());
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>{stu.hasConfiguredPassword ? 'Reset Password' : 'Issue Password'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleToggleStudentStatus(stu)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          {stu.accountStatus === 'active' ? (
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
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CREATE STUDENT MODAL */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Provision Student Credentials"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-lg space-y-4">
            <div className="flex items-start justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Provision Student Portal Account
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Close modal"
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateStudent} className="space-y-3 text-xs sm:text-sm">
              <div>
                <label
                  htmlFor="stu-prov-id"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
                >
                  University Student ID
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
              <div>
                <label
                  htmlFor="stu-prov-email"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
                >
                  Institutional Email (Optional)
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
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium whitespace-nowrap"
                  >
                    Regenerate
                  </button>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap"
                >
                  {busy ? 'Saving…' : 'Issue Student Credentials'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RESET STUDENT PASSWORD MODAL */}
      {resetTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Reset password for ${resetTarget.firstName} ${resetTarget.lastName}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-lg space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Issue Temporary Student Password
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {resetTarget.firstName} {resetTarget.lastName} · ID {resetTarget.studentId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                aria-label="Close modal"
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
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
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium whitespace-nowrap"
                  >
                    Regenerate
                  </button>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Save Temporary Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
