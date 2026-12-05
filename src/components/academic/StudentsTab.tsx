import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileSpreadsheet,
  Info,
  KeyRound,
  Search,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { getInstitutionTerminology } from '../../lib/institutionProfile';
import { roundDisplay } from '../../lib/outcomeEngine';
import { generateReadableTempPassword } from '../../lib/rbacPolicy';
import type {
  CourseAnalyticsSnapshot,
  CourseEnrolment,
  CourseRecord,
  StudentProfile,
} from '../../types/academic';

interface StudentsTabProps {
  course: CourseRecord;
  enrolments: CourseEnrolment[];
  students: StudentProfile[];
  analytics: CourseAnalyticsSnapshot;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onRefresh: () => Promise<void>;
}

interface RosterPreviewRow {
  rowNumber: number;
  studentId: string;
  firstName: string;
  lastName: string;
  email?: string;
  groupName?: string;
  status: string;
  issue?: string;
}

export const StudentsTab: React.FC<StudentsTabProps> = ({
  course,
  enrolments,
  students,
  analytics,
  getAuthHeaders,
  onRefresh,
}) => {
  const { isAdminAuthenticated } = useApp();
  const terms = getInstitutionTerminology(course.institutionType);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'withdrawn'>('all');
  const [selectedStudentUid, setSelectedStudentUid] = useState<string | null>(null);
  const [expandedEvidenceClo, setExpandedEvidenceClo] = useState<string | null>(null);

  // Manual enrolment form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newStudentId, setNewStudentId] = useState('');
  const [newFirstName, setNewFirstName] = useState('');
  const [newLastName, setNewLastName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newGroup, setNewGroup] = useState('');
  const [newInitialPassword, setNewInitialPassword] = useState('');
  const [issuedCredentialNotice, setIssuedCredentialNotice] = useState<{
    studentId: string;
    fullName: string;
    password: string;
  } | null>(null);
  const [copiedCred, setCopiedCred] = useState(false);
  const [resetPwValue, setResetPwValue] = useState('');
  const [showResetPwBox, setShowResetPwBox] = useState(false);
  const [editGroupValue, setEditGroupValue] = useState('');
  const [formMsg, setFormMsg] = useState<string | null>(null);

  // Roster Excel import preview
  const [importPreview, setImportPreview] = useState<{
    fileName: string;
    rows: RosterPreviewRow[];
    validCount: number;
    errorCount: number;
    duplicateCount: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  // Reset course-scoped UI state when switching courses
  useEffect(() => {
    setSelectedStudentUid(null);
    setExpandedEvidenceClo(null);
    setImportPreview(null);
    setFormMsg(null);
    setIssuedCredentialNotice(null);
    setShowAddForm(false);
    setShowResetPwBox(false);
    setResetPwValue('');
    setSearch('');
  }, [course.id]);

  const studentByUid = new Map(students.map((s) => [s.userId, s]));

  const filtered = enrolments.filter((e) => {
    if (statusFilter !== 'all' && e.status !== statusFilter) return false;
    const stu = studentByUid.get(e.studentUserId);
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const full = stu ? `${stu.firstName} ${stu.lastName}`.toLowerCase() : '';
    return e.studentId.toLowerCase().includes(q) || full.includes(q);
  });

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormMsg(null);
    setBusy(true);
    try {
      const headers = await getAuthHeaders();
      const trimmedPw = newInitialPassword.trim();
      const res = await fetch(`/api/academic/courses/${course.id}/students`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId: newStudentId,
          firstName: newFirstName,
          lastName: newLastName,
          email: newEmail,
          groupName: newGroup,
          initialPassword: trimmedPw || undefined,
          mustChangePassword: trimmedPw ? true : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not enroll student.');
      if (trimmedPw) {
        setIssuedCredentialNotice({
          studentId: newStudentId.trim(),
          fullName: `${newFirstName.trim()} ${newLastName.trim()}`,
          password: trimmedPw,
        });
      }
      setNewStudentId('');
      setNewFirstName('');
      setNewLastName('');
      setNewEmail('');
      setNewGroup('');
      setNewInitialPassword('');
      setShowAddForm(false);
      await onRefresh();
    } catch (err) {
      setFormMsg(err instanceof Error ? err.message : 'Error enrolling student.');
    } finally {
      setBusy(false);
    }
  };

  const handleIssueInitialStudentPassword = async (
    studentUserId: string,
    studentId: string,
    fullName: string
  ) => {
    const pw = resetPwValue.trim();
    if (!pw) return;
    setFormMsg(null);
    setBusy(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/academic/courses/${course.id}/students/${studentUserId}/reset-password`,
        {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ temporaryPassword: pw, mustChangePassword: true }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not issue initial student password.');
      setIssuedCredentialNotice({ studentId, fullName, password: pw });
      setResetPwValue('');
      setShowResetPwBox(false);
      await onRefresh();
    } catch (err) {
      setFormMsg(err instanceof Error ? err.message : 'Initial password setup failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRosterFileUpload = async (file: File) => {
    setBusy(true);
    setFormMsg(null);
    try {
      const headers = await getAuthHeaders();
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`/api/academic/courses/${course.id}/students/import/preview`, {
        method: 'POST',
        headers,
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Unable to parse spreadsheet.');
      setImportPreview(data);
    } catch (err) {
      setFormMsg(err instanceof Error ? err.message : 'Roster preview failed.');
    } finally {
      setBusy(false);
    }
  };

  const commitRosterImport = async () => {
    if (!importPreview) return;
    setBusy(true);
    setFormMsg(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/academic/courses/${course.id}/students/import/commit`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: importPreview.rows }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not commit roster import.');
      }
      setImportPreview(null);
      await onRefresh();
    } catch (err) {
      setFormMsg(err instanceof Error ? err.message : 'Roster import commit failed.');
    } finally {
      setBusy(false);
    }
  };

  const toggleEnrolmentStatus = async (
    enrol: CourseEnrolment,
    nextStatus: CourseEnrolment['status'],
    nextGroupName?: string
  ) => {
    setFormMsg(null);
    setBusy(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/academic/courses/${course.id}/enrolments/${enrol.id}`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: nextStatus,
          ...(nextGroupName !== undefined ? { groupName: nextGroupName } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not update enrolment status.');
      }
      await onRefresh();
    } catch (err) {
      setFormMsg(err instanceof Error ? err.message : 'Failed to update student enrolment.');
    } finally {
      setBusy(false);
    }
  };

  const selectedSummary = selectedStudentUid
    ? analytics.studentSummaries[selectedStudentUid]
    : null;
  const selectedProfile = selectedStudentUid ? studentByUid.get(selectedStudentUid) : null;
  const selectedEnrolment = selectedStudentUid
    ? enrolments.find((e) => e.studentUserId === selectedStudentUid) ?? null
    : null;

  useEffect(() => {
    setEditGroupValue(selectedEnrolment?.groupName || '');
    setShowResetPwBox(false);
    setResetPwValue('');
  }, [selectedStudentUid, selectedEnrolment?.groupName]);

  return (
    <div className="space-y-5">
      {/* Credential Governance Notice */}
      <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/20 px-4 py-3 text-xs text-slate-700 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-start gap-2">
          <Info className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
          <span>
            <strong>Portal Credential Governance:</strong> Institution IT Administrators can issue,
            reset, and bulk-export student &amp; parent/guardian portal credentials centrally in{' '}
            {isAdminAuthenticated ? (
              <Link to="/admin" className="font-semibold text-indigo-700 dark:text-indigo-300 underline">
                IT Admin Console (/admin)
              </Link>
            ) : (
              <code className="font-mono text-[11px]">/admin</code>
            )}
            . Educators can set an initial one-time password only for newly added passwordless students.
          </span>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search by ${terms.studentIdLabel} or name...`}
              className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm w-60"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'withdrawn')}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          >
            <option value="all">All ({enrolments.length})</option>
            <option value="active">Active ({analytics.activeEnrolledCount})</option>
            <option value="withdrawn">Withdrawn ({analytics.withdrawnCount})</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/academic/templates/roster.xlsx"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            Roster Template (.xlsx)
          </a>
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer focus-within:ring-2 focus-within:ring-indigo-500 focus-within:ring-offset-1">
            <FileSpreadsheet className="w-3.5 h-3.5 text-teal-600" />
            Import XLSX / CSV
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleRosterFileUpload(f);
                e.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Enroll Student
          </button>
        </div>
      </div>

      {formMsg && (
        <div
          role="alert"
          className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-700 dark:text-rose-300"
        >
          {formMsg}
        </div>
      )}

      {issuedCredentialNotice && (
        <div className="rounded-xl border border-teal-300 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <p className="font-semibold text-teal-950 dark:text-teal-200">
              Initial Student Portal Credentials Issued — {issuedCredentialNotice.fullName}
            </p>
            <p className="mt-0.5 text-teal-900 dark:text-teal-300 font-mono">
              {terms.studentIdLabel}: <strong>{issuedCredentialNotice.studentId}</strong> · Initial Password:{' '}
              <strong>{issuedCredentialNotice.password}</strong> (must change on first sign-in)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(
                  `${terms.studentIdLabel}: ${issuedCredentialNotice.studentId}\nTemporary Password: ${issuedCredentialNotice.password}`
                );
                setCopiedCred(true);
                setTimeout(() => setCopiedCred(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-400 bg-white dark:bg-slate-900 px-3 py-1.5 font-semibold text-teal-800 dark:text-teal-300"
            >
              {copiedCred ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedCred ? 'Copied' : 'Copy Credentials'}
            </button>
            <button
              type="button"
              onClick={() => setIssuedCredentialNotice(null)}
              className="p-1 text-slate-500 hover:text-slate-800"
              aria-label="Dismiss credential notice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Manual Enrolment Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddStudent}
          className="bg-white dark:bg-slate-900 rounded-xl border border-indigo-200 dark:border-indigo-900 p-4 space-y-3 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            <input
              required
              value={newStudentId}
              onChange={(e) => setNewStudentId(e.target.value)}
              placeholder={`${terms.studentIdLabel} (e.g. 002026099)`}
              className="px-2.5 py-2 rounded border border-slate-300 dark:border-slate-700 font-mono bg-white dark:bg-slate-950"
            />
            <input
              required
              value={newFirstName}
              onChange={(e) => setNewFirstName(e.target.value)}
              placeholder="First name"
              className="px-2.5 py-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              required
              value={newLastName}
              onChange={(e) => setNewLastName(e.target.value)}
              placeholder="Last name"
              className="px-2.5 py-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="Institutional email (opt)"
              className="px-2.5 py-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              value={newGroup}
              onChange={(e) => setNewGroup(e.target.value)}
              placeholder="Project group (opt)"
              className="px-2.5 py-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={newInitialPassword}
                onChange={(e) => setNewInitialPassword(e.target.value)}
                placeholder="Initial password for new student (opt, 8+ chars)"
                className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 font-mono w-72 bg-white dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={() => setNewInitialPassword(generateReadableTempPassword())}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
              >
                <KeyRound className="w-3.5 h-3.5 text-teal-600" />
                Generate Initial Password
              </button>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold cursor-pointer"
            >
              Add to {terms.courseSingular}
            </button>
          </div>
        </form>
      )}

      {/* Excel Roster Import Preview */}
      {importPreview && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-teal-300 dark:border-teal-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-display font-bold text-sm">
                Roster Import Preview — {importPreview.fileName}
              </h4>
              <p className="text-xs text-slate-500">
                Valid: {importPreview.validCount} • Duplicates/Already Enrolled:{' '}
                {importPreview.duplicateCount} • Errors: {importPreview.errorCount}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || importPreview.validCount === 0}
                onClick={() => void commitRosterImport()}
                className="px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Commit {importPreview.validCount} Valid Students
              </button>
            </div>
          </div>
          <div className="max-h-56 overflow-y-auto text-xs border border-slate-200 dark:border-slate-800 rounded">
            <table className="w-full text-left">
              <thead className="bg-slate-50 dark:bg-slate-800">
                <tr>
                  <th className="p-2">Row</th>
                  <th className="p-2">{terms.studentIdLabel}</th>
                  <th className="p-2">Name</th>
                  <th className="p-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {importPreview.rows.map((r) => (
                  <tr key={r.rowNumber}>
                    <td className="p-2 font-mono">{r.rowNumber}</td>
                    <td className="p-2 font-mono">{r.studentId || '—'}</td>
                    <td className="p-2">
                      {r.firstName} {r.lastName}
                    </td>
                    <td className="p-2">
                      {r.status === 'valid' ? (
                        <span className="text-teal-700 dark:text-teal-300 font-semibold">Valid</span>
                      ) : (
                        <span className="text-rose-600 dark:text-rose-300">{r.issue || r.status}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Main Split: Roster Table + Individual Student Course Profile */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div
          className={`${
            selectedSummary ? 'xl:col-span-7' : 'xl:col-span-12'
          } bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden`}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">{terms.studentIdLabel}</th>
                  <th className="px-4 py-2.5 font-semibold">Student Name</th>
                  <th className="px-4 py-2.5 font-semibold">Group</th>
                  <th className="px-4 py-2.5 font-semibold">{terms.outcomeCodePrefix}s Met (Latest)</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((enrol) => {
                  const stu = studentByUid.get(enrol.studentUserId);
                  const sum = analytics.studentSummaries[enrol.studentUserId];
                  const closList = sum ? Object.values(sum.cloMap) : [];
                  const met = closList.filter((c) => c.meetsThresholdOnLatest === true).length;
                  const assessed = closList.filter((c) => !c.hasInsufficientEvidence).length;
                  const isSel = selectedStudentUid === enrol.studentUserId;

                  return (
                    <tr
                      key={enrol.id}
                      className={
                        isSel
                          ? 'bg-indigo-50/60 dark:bg-indigo-950/30'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                      }
                    >
                      <td className="px-4 py-2.5 font-mono text-xs">{enrol.studentId}</td>
                      <td className="px-4 py-2.5 font-medium">
                        {stu ? `${stu.firstName} ${stu.lastName}` : enrol.studentId}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-500">{enrol.groupName || '—'}</td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums">
                        {enrol.status === 'withdrawn'
                          ? 'Excluded (Withdrawn)'
                          : `${met} / ${assessed} assessed`}
                      </td>
                      <td className="px-4 py-2.5">
                        <select
                          disabled={busy}
                          value={enrol.status}
                          onChange={(e) =>
                            void toggleEnrolmentStatus(
                              enrol,
                              e.target.value as CourseEnrolment['status']
                            )
                          }
                          className="text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-0.5"
                        >
                          <option value="active">Active</option>
                          <option value="withdrawn">Withdrawn</option>
                          <option value="inactive">Inactive</option>
                        </select>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedStudentUid(enrol.studentUserId)}
                          className="text-xs font-semibold text-indigo-700 dark:text-indigo-400 hover:underline cursor-pointer"
                        >
                          Inspect Profile
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Individual Student Profile Panel */}
        {selectedSummary && (
          <div className="xl:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-indigo-200 dark:border-indigo-900 p-5 space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-indigo-700 dark:text-indigo-400" />
                  <h3 className="font-display font-bold text-base">{selectedSummary.fullName}</h3>
                </div>
                <p className="font-mono text-xs text-slate-500 mt-0.5">
                  {terms.studentIdLabel}: {selectedSummary.studentId}
                  {selectedProfile?.email ? ` • ${selectedProfile.email}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedStudentUid(null);
                  setShowResetPwBox(false);
                }}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close student profile"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Project Group Assignment */}
            {selectedEnrolment && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="font-semibold text-slate-700 dark:text-slate-200">
                  Project Group:
                </label>
                <div className="flex items-center gap-2">
                  <input
                    value={editGroupValue}
                    onChange={(e) => setEditGroupValue(e.target.value)}
                    placeholder="e.g. Team Alpha"
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs w-36"
                  />
                  <button
                    type="button"
                    disabled={busy || editGroupValue.trim() === (selectedEnrolment.groupName || '')}
                    onClick={() =>
                      void toggleEnrolmentStatus(
                        selectedEnrolment,
                        selectedEnrolment.status,
                        editGroupValue.trim()
                      )
                    }
                    className="px-2.5 py-1 rounded bg-indigo-950 dark:bg-indigo-600 text-white font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    Save Group
                  </button>
                </div>
              </div>
            )}

            {/* Student Portal Access Credential Action (Initial Password ONLY for passwordless students) */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2 text-xs">
              {selectedProfile?.hasConfiguredPassword ? (
                <div className="flex items-start gap-2 text-slate-600 dark:text-slate-300">
                  <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-slate-800 dark:text-white">
                      Portal Account Active
                    </span>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Password resets and bulk credential exports are managed by your Institution IT
                      Administrator in <code className="font-mono">/admin</code>.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      Student Portal Access (No Password Issued Yet)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowResetPwBox((v) => !v);
                        if (!resetPwValue) setResetPwValue(generateReadableTempPassword());
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      Issue Initial Password
                    </button>
                  </div>
                  {showResetPwBox && selectedStudentUid && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        value={resetPwValue}
                        onChange={(e) => setResetPwValue(e.target.value)}
                        placeholder="Initial password (8+ chars)"
                        className="flex-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleIssueInitialStudentPassword(
                            selectedStudentUid,
                            selectedSummary.studentId,
                            selectedSummary.fullName
                          )
                        }
                        className="px-3 py-1.5 rounded bg-indigo-950 dark:bg-indigo-600 text-white font-semibold whitespace-nowrap cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Assessment History */}
            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Formal Assessment History
              </h4>
              {selectedSummary.assessmentScores.map((as) => (
                <div
                  key={as.assessmentId}
                  className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between text-xs"
                >
                  <div>
                    <span className="font-semibold">{as.assessmentName}</span>
                    <span className="ml-1.5 text-[10px] uppercase text-slate-400">
                      ({as.releaseStatus})
                    </span>
                  </div>
                  <span className="font-mono font-bold tabular-nums">
                    {as.percent !== null
                      ? `${roundDisplay(as.earnedMarks, 1)}/${as.maxMarks} (${roundDisplay(as.percent)}%)`
                      : as.status === 'not_graded'
                        ? '— Not graded'
                        : as.status}
                  </span>
                </div>
              ))}
            </div>

            {/* CLO Evidence Drill-Down */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {terms.outcomeCodePrefix} Performance &amp; Exercise-Level Provenance
              </h4>
              {Object.values(selectedSummary.cloMap).map((c) => {
                const open = expandedEvidenceClo === c.cloId;
                return (
                  <div
                    key={c.cloId}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedEvidenceClo(open ? null : c.cloId)}
                      className="w-full p-2.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer text-left"
                    >
                      <div>
                        <span className="font-mono font-bold text-indigo-700 dark:text-indigo-400">
                          {c.cloCode}
                        </span>{' '}
                        <span className="text-slate-700 dark:text-slate-300">
                          {c.shortDescription}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-bold tabular-nums">
                          {c.latestPercent !== null ? `${roundDisplay(c.latestPercent)}%` : 'N/A'}
                        </span>
                        {c.improvementDeltaPoints !== null && (
                          <span className="font-mono text-[11px] text-teal-700 dark:text-teal-400">
                            ({c.improvementDeltaPoints >= 0 ? '+' : ''}
                            {roundDisplay(c.improvementDeltaPoints)} pp)
                          </span>
                        )}
                        {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </div>
                    </button>
                    {open && (
                      <div className="px-3 pb-3 pt-1 border-t border-slate-100 dark:border-slate-800 space-y-1.5 bg-slate-50/60 dark:bg-slate-800/30">
                        <p className="text-slate-600 dark:text-slate-300">{c.interpretationNote}</p>
                        <p className="font-mono text-[11px] text-slate-500">
                          Latest: {c.latestPercent !== null ? `${roundDisplay(c.latestPercent)}%` : 'N/A'} • Cumulative:{' '}
                          {c.cumulativePercent !== null ? `${roundDisplay(c.cumulativePercent)}%` : 'N/A'}
                        </p>
                        {c.assessmentHistory.map((h) => (
                          <div key={h.assessmentId} className="pl-2 border-l-2 border-indigo-400 space-y-0.5">
                            <p className="font-semibold">
                              {h.assessmentName}: {roundDisplay(h.earnedMarks, 1)}/{roundDisplay(h.maxMarks, 1)} (
                              {roundDisplay(h.percent)}%)
                            </p>
                            {h.contributions.map((ct) => (
                              <p key={ct.itemId} className="text-[11px] text-slate-500">
                                • {ct.itemLabel}: {roundDisplay(ct.earnedMarks, 1)}/{roundDisplay(ct.maxMarks, 1)} (
                                {ct.measurementType === 'direct' ? 'Direct' : 'Allocated estimate'})
                                {ct.groupNote ? ` — ${ct.groupNote}` : ''}
                              </p>
                            ))}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
