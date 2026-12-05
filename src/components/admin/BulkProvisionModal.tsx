import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { getInstitutionTerminology } from '../../lib/institutionProfile';
import { generateReadableTempPassword } from '../../lib/rbacPolicy';
import type { InstitutionType, StaffRole } from '../../types/rbac';
import { AccessibleModal } from '../ui/AccessibleModal';

export interface BulkProvisionModalProps {
  isOpen: boolean;
  onClose: () => void;
  entityType: 'staff' | 'students';
  institutionId: string;
  institutionName: string;
  institutionType?: InstitutionType;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onSuccess: () => Promise<void>;
}

interface ParsedStaffRow {
  rowNum: number;
  fullName: string;
  email: string;
  role: Extract<StaffRole, 'professor' | 'academic_dean' | 'institution_admin'>;
  title: string;
  department: string;
  temporaryPassword: string;
  valid: boolean;
  issue?: string;
}

interface ParsedStudentRow {
  rowNum: number;
  studentId: string;
  firstName: string;
  lastName: string;
  email: string;
  gradeLevel: string;
  homeroom: string;
  guardianName: string;
  guardianEmail: string;
  temporaryPassword: string;
  valid: boolean;
  issue?: string;
}

interface IssuedSlipRow {
  roleLabel: string;
  fullName: string;
  identifier: string;
  temporaryPassword: string;
  departmentOrClass: string;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function detectDelimiter(sampleLine: string): string {
  if (sampleLine.includes('\t')) return '\t';
  if (sampleLine.split(';').length > sampleLine.split(',').length) return ';';
  return ',';
}

function normalizeStaffRole(
  raw: string | undefined
): Extract<StaffRole, 'professor' | 'academic_dean' | 'institution_admin'> {
  const clean = (raw || '').trim().toLowerCase();
  if (
    clean === 'institution_admin' ||
    clean === 'it_admin' ||
    clean === 'it' ||
    clean === 'admin'
  ) {
    return 'institution_admin';
  }
  if (
    clean === 'academic_dean' ||
    clean === 'dean' ||
    clean === 'principal' ||
    clean === 'coordinator' ||
    clean === 'leadership'
  ) {
    return 'academic_dean';
  }
  return 'professor';
}

function escapeCsvCell(val: string): string {
  if (/[",\r\n]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export const BulkProvisionModal: React.FC<BulkProvisionModalProps> = ({
  isOpen,
  onClose,
  entityType,
  institutionId,
  institutionName,
  institutionType,
  getAuthHeaders,
  onSuccess,
}) => {
  const term = useMemo(() => getInstitutionTerminology(institutionType), [institutionType]);
  const [csvText, setCsvText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issuedCredentials, setIssuedCredentials] = useState<IssuedSlipRow[] | null>(null);
  const [importSummary, setImportSummary] = useState<string | null>(null);

  const sampleCsv = useMemo(() => {
    if (entityType === 'staff') {
      return institutionType === 'school'
        ? [
            'fullName,email,role,title,department',
            'Nadine Mansour,n.mansour@school.edu,professor,Mathematics Teacher,Middle School Math',
            'Karim Saab,k.saab@school.edu,academic_dean,Curriculum Coordinator,Academic Leadership',
          ].join('\n')
        : [
            'fullName,email,role,title,department',
            'Dr. Maya Haddad,m.haddad@university.edu,professor,Associate Professor,Business & Economics',
            'Dr. Sami Nassar,s.nassar@university.edu,academic_dean,Dean of Faculty,Engineering',
          ].join('\n');
    }
    return institutionType === 'school'
      ? [
          'studentId,firstName,lastName,email,gradeLevel,homeroom,guardianName,guardianEmail',
          '002026101,Lea,Khoury,lea.k@school.edu,Grade 8,8B,Rania Khoury,rania.khoury@family.com',
          '002026102,Omar,Fares,omar.f@school.edu,Grade 8,8B,Tarek Fares,tarek.fares@family.com',
        ].join('\n')
      : [
          'studentId,firstName,lastName,email,gradeLevel,homeroom',
          '002026101,Lea,Khoury,lea.khoury@university.edu,Undergraduate,Section A',
          '002026102,Omar,Fares,omar.fares@university.edu,Undergraduate,Section A',
        ].join('\n');
  }, [entityType, institutionType]);

  const parsedStaff = useMemo<ParsedStaffRow[]>(() => {
    if (entityType !== 'staff' || !csvText.trim()) return [];
    const rawLines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (rawLines.length === 0) return [];
    const delimiter = detectDelimiter(rawLines[0]);
    const firstCols = splitCsvLine(rawLines[0], delimiter).map((c) => c.toLowerCase());
    const hasHeader =
      firstCols.some((c) => c.includes('email') || c.includes('name') || c.includes('role'));

    const dataLines = hasHeader ? rawLines.slice(1) : rawLines;
    const colIndex = (names: string[], fallback: number) => {
      if (!hasHeader) return fallback;
      const idx = firstCols.findIndex((h) => names.some((n) => h === n || h.includes(n)));
      return idx >= 0 ? idx : fallback;
    };

    const nameIdx = colIndex(['fullname', 'full_name', 'name'], 0);
    const emailIdx = colIndex(['email', 'mail'], 1);
    const roleIdx = colIndex(['role', 'type'], 2);
    const titleIdx = colIndex(['title', 'position'], 3);
    const deptIdx = colIndex(['department', 'dept', 'subject', 'faculty'], 4);
    const pwIdx = hasHeader
      ? firstCols.findIndex((h) => h.includes('password') || h.includes('temp'))
      : 5;

    const seenEmails = new Set<string>();
    return dataLines.map((line, i) => {
      const cols = splitCsvLine(line, delimiter);
      const fullName = (cols[nameIdx] || '').trim();
      const email = (cols[emailIdx] || '').trim().toLowerCase();
      const role = normalizeStaffRole(cols[roleIdx]);
      const title =
        (cols[titleIdx] || '').trim() ||
        (role === 'academic_dean'
          ? term.leadershipRoleLabel
          : role === 'institution_admin'
          ? 'IT Administrator'
          : term.educatorSingular);
      const department = (cols[deptIdx] || '').trim();
      const suppliedPw = pwIdx >= 0 ? (cols[pwIdx] || '').trim() : '';
      const temporaryPassword = suppliedPw.length >= 8 ? suppliedPw : generateReadableTempPassword();

      let issue: string | undefined;
      if (!fullName || fullName.length < 2) issue = 'Missing full name';
      else if (!email || !email.includes('@')) issue = 'Invalid institutional email';
      else if (seenEmails.has(email)) issue = 'Duplicate email in batch';
      seenEmails.add(email);

      return {
        rowNum: i + 1,
        fullName,
        email,
        role,
        title,
        department,
        temporaryPassword,
        valid: !issue,
        issue,
      };
    });
  }, [entityType, csvText, term]);

  const parsedStudents = useMemo<ParsedStudentRow[]>(() => {
    if (entityType !== 'students' || !csvText.trim()) return [];
    const rawLines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (rawLines.length === 0) return [];
    const delimiter = detectDelimiter(rawLines[0]);
    const firstCols = splitCsvLine(rawLines[0], delimiter).map((c) => c.toLowerCase());
    const hasHeader = firstCols.some(
      (c) =>
        c.includes('studentid') ||
        c.includes('student_id') ||
        c.includes('firstname') ||
        c.includes('first_name')
    );

    const dataLines = hasHeader ? rawLines.slice(1) : rawLines;
    const colIndex = (names: string[], fallback: number) => {
      if (!hasHeader) return fallback;
      const idx = firstCols.findIndex((h) => names.some((n) => h === n || h.includes(n)));
      return idx >= 0 ? idx : fallback;
    };

    const idIdx = colIndex(['studentid', 'student_id', 'id', 'roll'], 0);
    const firstIdx = colIndex(['firstname', 'first_name', 'first'], 1);
    const lastIdx = colIndex(['lastname', 'last_name', 'last', 'surname'], 2);
    const emailIdx = colIndex(['studentemail', 'email'], 3);
    const gradeIdx = colIndex(['gradelevel', 'grade_level', 'grade', 'level'], 4);
    const roomIdx = colIndex(['homeroom', 'section', 'class'], 5);
    const gNameIdx = colIndex(['guardianname', 'guardian_name', 'parentname', 'parent'], 6);
    const gEmailIdx = colIndex(['guardianemail', 'guardian_email', 'parentemail'], 7);
    const pwIdx = hasHeader
      ? firstCols.findIndex((h) => h.includes('password') || h.includes('temp'))
      : -1;

    const seenIds = new Set<string>();
    return dataLines.map((line, i) => {
      const cols = splitCsvLine(line, delimiter);
      const studentId = (cols[idIdx] || '').trim();
      const firstName = (cols[firstIdx] || '').trim();
      const lastName = (cols[lastIdx] || '').trim();
      const email = (cols[emailIdx] || '').trim();
      const gradeLevel = (cols[gradeIdx] || '').trim();
      const homeroom = (cols[roomIdx] || '').trim();
      const guardianName = (cols[gNameIdx] || '').trim();
      const guardianEmail = (cols[gEmailIdx] || '').trim();
      const suppliedPw = pwIdx >= 0 ? (cols[pwIdx] || '').trim() : '';
      const temporaryPassword = suppliedPw.length >= 8 ? suppliedPw : generateReadableTempPassword();

      let issue: string | undefined;
      if (!studentId) issue = 'Missing Student ID';
      else if (!firstName || !lastName) issue = 'First & last name required';
      else if (seenIds.has(studentId)) issue = 'Duplicate Student ID in batch';
      seenIds.add(studentId);

      return {
        rowNum: i + 1,
        studentId,
        firstName,
        lastName,
        email,
        gradeLevel,
        homeroom,
        guardianName,
        guardianEmail,
        temporaryPassword,
        valid: !issue,
        issue,
      };
    });
  }, [entityType, csvText]);

  const validCount =
    entityType === 'staff'
      ? parsedStaff.filter((r) => r.valid).length
      : parsedStudents.filter((r) => r.valid).length;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
        setIssuedCredentials(null);
        setImportSummary(null);
        setError(null);
      }
    };
    reader.readAsText(file);
  };

  const handleCommitBulk = async () => {
    setError(null);
    setBusy(true);
    try {
      const headers = await getAuthHeaders();
      if (entityType === 'staff') {
        const validRows = parsedStaff.filter((r) => r.valid);
        if (validRows.length === 0) throw new Error('No valid staff rows to import.');

        const res = await fetch(`/api/admin/institutions/${institutionId}/staff/bulk`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rows: validRows.map((r) => ({
              fullName: r.fullName,
              email: r.email,
              role: r.role,
              title: r.title,
              department: r.department,
              temporaryPassword: r.temporaryPassword,
              mustChangePassword: true,
            })),
            staff: validRows.map((r) => ({
              fullName: r.fullName,
              email: r.email,
              role: r.role,
              title: r.title,
              department: r.department,
              temporaryPassword: r.temporaryPassword,
              mustChangePassword: true,
            })),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Bulk staff import failed.');

        const serverCreated = Array.isArray(data.created) ? data.created : null;
        const serverIssued = Array.isArray(data.issuedCredentials || data.credentials)
          ? (data.issuedCredentials || data.credentials)
          : null;

        const slips: IssuedSlipRow[] = serverCreated
          ? serverCreated.map(
              (item: {
                staff?: { role?: string; fullName?: string; email?: string; department?: string };
                temporaryPassword?: string;
              }) => ({
                roleLabel:
                  item.staff?.role === 'academic_dean'
                    ? term.leadershipRoleLabel
                    : item.staff?.role === 'institution_admin'
                    ? 'IT Administrator'
                    : term.educatorSingular,
                fullName: item.staff?.fullName || '',
                identifier: item.staff?.email || '',
                temporaryPassword: item.temporaryPassword || '',
                departmentOrClass: item.staff?.department || '',
              })
            )
          : serverIssued
          ? serverIssued.map((item: Record<string, string>) => ({
              roleLabel: item.role || term.educatorSingular,
              fullName: item.fullName || item.name || '',
              identifier: item.email || item.identifier || '',
              temporaryPassword: item.temporaryPassword || item.password || '',
              departmentOrClass: item.department || '',
            }))
          : validRows.map((r) => ({
              roleLabel:
                r.role === 'academic_dean'
                  ? term.leadershipRoleLabel
                  : r.role === 'institution_admin'
                  ? 'IT Administrator'
                  : term.educatorSingular,
              fullName: r.fullName,
              identifier: r.email,
              temporaryPassword: r.temporaryPassword,
              departmentOrClass: r.department,
            }));

        const createdCount =
          data.createdCount ?? (serverCreated ? serverCreated.length : slips.length);
        const skippedCount =
          data.skippedCount ?? (Array.isArray(data.skipped) ? data.skipped.length : 0);
        setIssuedCredentials(slips);
        setImportSummary(
          `Provisioned ${createdCount} staff account(s)${
            skippedCount ? ` (${skippedCount} existing skipped)` : ''
          }. Download the one-time credential slips CSV before closing.`
        );
        await onSuccess();
      } else {
        const validRows = parsedStudents.filter((r) => r.valid);
        if (validRows.length === 0) throw new Error('No valid student rows to import.');

        const res = await fetch(`/api/admin/institutions/${institutionId}/students/bulk`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            generatePasswords: true,
            rows: validRows.map((r) => ({
              studentId: r.studentId,
              firstName: r.firstName,
              lastName: r.lastName,
              email: r.email || undefined,
              gradeLevel: r.gradeLevel || undefined,
              homeroom: r.homeroom || undefined,
              guardianName: r.guardianName || undefined,
              guardianEmail: r.guardianEmail || undefined,
              temporaryPassword: r.temporaryPassword,
              mustChangePassword: true,
            })),
            students: validRows.map((r) => ({
              studentId: r.studentId,
              firstName: r.firstName,
              lastName: r.lastName,
              email: r.email || undefined,
              gradeLevel: r.gradeLevel || undefined,
              homeroom: r.homeroom || undefined,
              guardianName: r.guardianName || undefined,
              guardianEmail: r.guardianEmail || undefined,
              temporaryPassword: r.temporaryPassword,
              mustChangePassword: true,
            })),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Bulk student import failed.');

        const serverProvisioned = Array.isArray(data.provisioned) ? data.provisioned : null;
        const serverIssued = Array.isArray(data.issuedCredentials || data.credentials)
          ? (data.issuedCredentials || data.credentials)
          : null;

        const rowLookup = new Map(validRows.map((r) => [r.studentId, r]));

        const slips: IssuedSlipRow[] = serverProvisioned
          ? serverProvisioned.map(
              (item: {
                studentId?: string;
                fullName?: string;
                temporaryPassword?: string;
              }) => {
                const orig = item.studentId ? rowLookup.get(item.studentId) : undefined;
                return {
                  roleLabel: 'Student',
                  fullName:
                    item.fullName ||
                    (orig ? `${orig.firstName} ${orig.lastName}`.trim() : ''),
                  identifier: item.studentId || '',
                  temporaryPassword:
                    item.temporaryPassword || orig?.temporaryPassword || '',
                  departmentOrClass: orig
                    ? [orig.gradeLevel, orig.homeroom].filter(Boolean).join(' · ')
                    : '',
                };
              }
            )
          : serverIssued
          ? serverIssued.map((item: Record<string, string>) => ({
              roleLabel: 'Student',
              fullName:
                item.fullName ||
                `${item.firstName || ''} ${item.lastName || ''}`.trim(),
              identifier: item.studentId || item.identifier || '',
              temporaryPassword: item.temporaryPassword || item.password || '',
              departmentOrClass:
                [item.gradeLevel, item.homeroom].filter(Boolean).join(' · '),
            }))
          : validRows.map((r) => ({
              roleLabel: 'Student',
              fullName: `${r.firstName} ${r.lastName}`.trim(),
              identifier: r.studentId,
              temporaryPassword: r.temporaryPassword,
              departmentOrClass: [r.gradeLevel, r.homeroom].filter(Boolean).join(' · '),
            }));

        const createdCount =
          data.createdCount ?? (serverProvisioned ? serverProvisioned.length : slips.length);
        const errorCount = Array.isArray(data.errors) ? data.errors.length : 0;
        setIssuedCredentials(slips);
        setImportSummary(
          `Provisioned ${createdCount} student account(s)${
            errorCount ? ` (${errorCount} skipped)` : ''
          }. Download the printable homeroom/cohort credential slips CSV below.`
        );
        await onSuccess();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk provisioning failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadSlipsCsv = () => {
    if (!issuedCredentials || issuedCredentials.length === 0) return;
    const header = [
      'Institution',
      'Role',
      'Full Name',
      entityType === 'staff' ? 'Institutional Email' : term.studentIdLabel,
      'Temporary Password',
      entityType === 'staff' ? term.departmentOrSubjectLabel : 'Grade / Homeroom',
    ]
      .map(escapeCsvCell)
      .join(',');

    const rows = issuedCredentials.map((s) =>
      [
        institutionName,
        s.roleLabel,
        s.fullName,
        s.identifier,
        s.temporaryPassword,
        s.departmentOrClass,
      ]
        .map(escapeCsvCell)
        .join(',')
    );

    const csv = '\uFEFF' + [header, ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ConceptLens_Issued_${entityType === 'staff' ? 'Staff' : 'Student'}_Credentials.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleResetAndClose = () => {
    setCsvText('');
    setError(null);
    setIssuedCredentials(null);
    setImportSummary(null);
    onClose();
  };

  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={handleResetAndClose}
      maxWidthClass="max-w-3xl"
      icon={<FileSpreadsheet className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />}
      title={
        entityType === 'staff'
          ? `Bulk Import ${term.educatorPlural}`
          : 'Bulk Import Students & Issue Credentials'
      }
      subtitle={
        <span>
          Institution: <strong>{institutionName}</strong> • Upload a CSV file or paste spreadsheet
          rows directly. Strong temporary passwords are generated automatically.
        </span>
      }
    >
      <div className="space-y-4 text-xs sm:text-sm">
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200 flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {issuedCredentials ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-teal-300 dark:border-teal-800 bg-teal-50/80 dark:bg-teal-950/40 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-teal-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-teal-950 dark:text-teal-200">
                    Bulk Provisioning Completed
                  </p>
                  <p className="text-xs text-teal-900 dark:text-teal-300">{importSummary}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleDownloadSlipsCsv}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download Issued Credentials CSV ({issuedCredentials.length} slips)</span>
              </button>
            </div>

            <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Name</th>
                    <th className="px-3 py-2 font-semibold">Identifier</th>
                    <th className="px-3 py-2 font-semibold">Temporary Password</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {issuedCredentials.slice(0, 50).map((item, idx) => (
                    <tr key={`${item.identifier}-${idx}`}>
                      <td className="px-3 py-2 font-medium">{item.fullName}</td>
                      <td className="px-3 py-2 font-mono">{item.identifier}</td>
                      <td className="px-3 py-2 font-mono text-indigo-700 dark:text-indigo-300 font-semibold">
                        {item.temporaryPassword}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={handleResetAndClose}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload CSV File</span>
                  <input
                    type="file"
                    accept=".csv,.txt,text/csv,text/plain"
                    onChange={handleFileUpload}
                    className="sr-only"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setCsvText(sampleCsv)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Load Example CSV
                </button>
              </div>

              <span className="text-[11px] text-slate-500 font-mono">
                {entityType === 'staff'
                  ? 'fullName, email, role, title, department'
                  : 'studentId, firstName, lastName, email, gradeLevel, homeroom'}
              </span>
            </div>

            <div>
              <label
                htmlFor="bulk-csv-textarea"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1"
              >
                Paste CSV Rows (Leading Zeros Preserved)
              </label>
              <textarea
                id="bulk-csv-textarea"
                rows={5}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder={sampleCsv}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
              />
            </div>

            {/* Preview Table */}
            {(parsedStaff.length > 0 || parsedStudents.length > 0) && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Preview ({validCount} valid of{' '}
                    {entityType === 'staff' ? parsedStaff.length : parsedStudents.length} rows)
                  </span>
                </div>
                <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-400">
                      {entityType === 'staff' ? (
                        <tr>
                          <th className="px-3 py-2">#</th>
                          <th className="px-3 py-2">Name</th>
                          <th className="px-3 py-2">Email</th>
                          <th className="px-3 py-2">Role</th>
                          <th className="px-3 py-2">Validation</th>
                        </tr>
                      ) : (
                        <tr>
                          <th className="px-3 py-2">#</th>
                          <th className="px-3 py-2">{term.studentIdLabel}</th>
                          <th className="px-3 py-2">Student Name</th>
                          <th className="px-3 py-2">Grade / Homeroom</th>
                          <th className="px-3 py-2">Validation</th>
                        </tr>
                      )}
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {entityType === 'staff'
                        ? parsedStaff.slice(0, 40).map((r) => (
                            <tr key={r.rowNum}>
                              <td className="px-3 py-1.5 font-mono text-slate-400">{r.rowNum}</td>
                              <td className="px-3 py-1.5 font-medium">{r.fullName || '—'}</td>
                              <td className="px-3 py-1.5 font-mono">{r.email || '—'}</td>
                              <td className="px-3 py-1.5">{r.role}</td>
                              <td className="px-3 py-1.5">
                                {r.valid ? (
                                  <span className="text-teal-700 dark:text-teal-400 font-semibold">
                                    Ready
                                  </span>
                                ) : (
                                  <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                    {r.issue}
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))
                        : parsedStudents.slice(0, 40).map((r) => (
                            <tr key={r.rowNum}>
                              <td className="px-3 py-1.5 font-mono text-slate-400">{r.rowNum}</td>
                              <td className="px-3 py-1.5 font-mono">{r.studentId || '—'}</td>
                              <td className="px-3 py-1.5 font-medium">
                                {r.firstName} {r.lastName}
                              </td>
                              <td className="px-3 py-1.5 text-slate-500">
                                {[r.gradeLevel, r.homeroom].filter(Boolean).join(' · ') || '—'}
                              </td>
                              <td className="px-3 py-1.5">
                                {r.valid ? (
                                  <span className="text-teal-700 dark:text-teal-400 font-semibold">
                                    Ready
                                  </span>
                                ) : (
                                  <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                    {r.issue}
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={handleResetAndClose}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || validCount === 0}
                onClick={() => void handleCommitBulk()}
                className="px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {busy ? 'Importing…' : `Import ${validCount} Valid Account(s)`}
              </button>
            </div>
          </>
        )}
      </div>
    </AccessibleModal>
  );
};
