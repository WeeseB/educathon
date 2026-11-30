import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { roundDisplay } from '../../lib/outcomeEngine';
import { Callout, DataFrame, EmptyState, Overline, ProgressBar, SectionCard, SelectField, cn } from '../../design/components';
import { Badge, type BadgeTone } from '../../design/ui/Badge';
import { Button } from '../../design/ui/Button';
import { Input } from '../../design/ui/Input';
import { DialogCloseButton, DialogDescription, DialogRoot, DialogTitle, SheetContent } from '../../design/ui/Dialog';
import { useT } from '../../i18n/t';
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

const ENROLMENT_TONE: Record<CourseEnrolment['status'], BadgeTone> = {
  active: 'attained',
  withdrawn: 'not-graded',
  inactive: 'partial',
};

/** Purely presentational: initials avatar for the roster. */
function Initials({ name }: { name: string }) {
  const parts = name.trim().split(/\s+/);
  const ini = ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  return (
    <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[11px] font-semibold text-accent-text">
      {ini || '?'}
    </span>
  );
}

/** Purely presentational: one step of the roster import flow. */
function ImportStep({ n, label, state }: { n: number; label: string; state: 'done' | 'current' | 'todo' }) {
  return (
    <li className="flex min-w-0 items-center gap-2">
      <span
        className={cn(
          'flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums',
          state === 'done' && 'bg-attained-soft text-attained',
          state === 'current' && 'bg-accent text-accent-fg',
          state === 'todo' && 'border border-line-strong text-faint',
        )}
      >
        {state === 'done' ? <Check className="size-3.5" aria-hidden /> : n}
      </span>
      <span className={cn('truncate text-[13px] font-medium', state === 'todo' ? 'text-faint' : 'text-ink')}>{label}</span>
    </li>
  );
}

export const StudentsTab: React.FC<StudentsTabProps> = ({
  course,
  enrolments,
  students,
  analytics,
  getAuthHeaders,
  onRefresh,
}) => {
  const t = useT();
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
      const res = await fetch(`/api/academic/courses/${course.id}/students`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId: newStudentId,
          firstName: newFirstName,
          lastName: newLastName,
          email: newEmail,
          groupName: newGroup,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not enroll student.');
      setNewStudentId('');
      setNewFirstName('');
      setNewLastName('');
      setNewEmail('');
      setNewGroup('');
      setShowAddForm(false);
      await onRefresh();
    } catch (err) {
      setFormMsg(err instanceof Error ? err.message : 'Error enrolling student.');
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
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/academic/courses/${course.id}/students/import/commit`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: importPreview.rows }),
      });
      if (res.ok) {
        setImportPreview(null);
        await onRefresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleEnrolmentStatus = async (enrol: CourseEnrolment, nextStatus: CourseEnrolment['status']) => {
    const headers = await getAuthHeaders();
    await fetch(`/api/academic/courses/${course.id}/enrolments/${enrol.id}`, {
      method: 'PATCH',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    await onRefresh();
  };

  const selectedSummary = selectedStudentUid
    ? analytics.studentSummaries[selectedStudentUid]
    : null;
  const selectedProfile = selectedStudentUid ? studentByUid.get(selectedStudentUid) : null;

  const statusLabel = (s: CourseEnrolment['status']) =>
    s === 'active' ? t('Active') : s === 'withdrawn' ? t('Withdrawn') : t('Inactive');

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="no-print flex flex-col gap-3 rounded-card border border-line bg-surface p-3 shadow-raise lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('Search by Student ID or name...')}
              aria-label={t('Search students')}
              className="pl-9"
            />
          </div>
          <SelectField
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'withdrawn')}
            aria-label={t('Filter by enrolment status')}
            className="w-full sm:w-auto"
          >
            <option value="all">{t('All ({n})', { n: enrolments.length })}</option>
            <option value="active">{t('Active ({n})', { n: analytics.activeEnrolledCount })}</option>
            <option value="withdrawn">{t('Withdrawn ({n})', { n: analytics.withdrawnCount })}</option>
          </SelectField>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/academic/templates/roster.xlsx"
            className="inline-flex h-8 items-center gap-2 rounded-control border border-line bg-surface px-3 text-[13px] font-medium text-ink transition-colors hover:bg-hover [&>svg]:size-4"
          >
            <Download aria-hidden />
            {t('Roster Template (.xlsx)')}
          </a>
          <label
            className={cn(
              'inline-flex h-8 cursor-pointer items-center gap-2 rounded-control border border-line bg-surface px-3 text-[13px] font-medium text-ink transition-colors hover:bg-hover focus-within:border-accent [&>svg]:size-4',
              busy && 'opacity-60',
            )}
          >
            <FileSpreadsheet className="text-attained" aria-hidden />
            {t('Import XLSX / CSV')}
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleRosterFileUpload(f);
              }}
            />
          </label>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setShowAddForm((v) => !v)}
            aria-expanded={showAddForm}
          >
            <UserPlus aria-hidden />
            {t('Enroll Student')}
          </Button>
        </div>
      </div>

      {formMsg && (
        <Callout tone="gap" icon={<AlertCircle />}>
          {formMsg}
        </Callout>
      )}

      {/* Manual Enrolment Form */}
      {showAddForm && (
        <SectionCard
          title={t('Enroll a student manually')}
          description={t('Required fields are marked with *. The student is added to this course immediately.')}
          actions={
            <Button variant="ghost" size="icon-sm" aria-label={t('Close enrolment form')} onClick={() => setShowAddForm(false)}>
              <X aria-hidden />
            </Button>
          }
          className="no-print"
        >
          <form onSubmit={handleAddStudent} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="space-y-1.5">
              <span className="block text-[13px] font-medium text-ink">{t('Student ID')} *</span>
              <Input
                required
                value={newStudentId}
                onChange={(e) => setNewStudentId(e.target.value)}
                placeholder={t('e.g. 002026099')}
                className="font-mono"
              />
            </label>
            <label className="space-y-1.5">
              <span className="block text-[13px] font-medium text-ink">{t('First name')} *</span>
              <Input required value={newFirstName} onChange={(e) => setNewFirstName(e.target.value)} />
            </label>
            <label className="space-y-1.5">
              <span className="block text-[13px] font-medium text-ink">{t('Last name')} *</span>
              <Input required value={newLastName} onChange={(e) => setNewLastName(e.target.value)} />
            </label>
            <label className="space-y-1.5">
              <span className="block text-[13px] font-medium text-ink">{t('Institutional email')}</span>
              <Input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder={t('Optional')} />
            </label>
            <label className="space-y-1.5">
              <span className="block text-[13px] font-medium text-ink">{t('Project group')}</span>
              <Input value={newGroup} onChange={(e) => setNewGroup(e.target.value)} placeholder={t('Optional')} />
            </label>
            <div className="flex items-end gap-2">
              <Button type="button" variant="outline" onClick={() => setShowAddForm(false)}>
                {t('Cancel')}
              </Button>
              <Button type="submit" variant="primary" disabled={busy} className="flex-1 sm:flex-none">
                {t('Add to Course')}
              </Button>
            </div>
          </form>
        </SectionCard>
      )}

      {/* Excel Roster Import Preview */}
      {importPreview && (
        <SectionCard
          className="no-print"
          title={t('Roster Import Preview — {file}', { file: importPreview.fileName })}
          description={t('Review every row before committing. Only valid rows are enrolled.')}
          padded={false}
        >
          <div className="space-y-4 p-5">
            <ol className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-4" aria-label={t('Import steps')}>
              <ImportStep n={1} label={t('Template')} state="done" />
              <ImportStep n={2} label={t('Upload')} state="done" />
              <ImportStep n={3} label={t('Preview')} state="current" />
              <ImportStep n={4} label={t('Commit')} state="todo" />
            </ol>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="attained">{t('Valid: {n}', { n: importPreview.validCount })}</Badge>
              <Badge tone="partial">{t('Duplicates/Already Enrolled: {n}', { n: importPreview.duplicateCount })}</Badge>
              <Badge tone="gap">{t('Errors: {n}', { n: importPreview.errorCount })}</Badge>
            </div>
          </div>
          <DataFrame className="max-h-72 rounded-none border-x-0 border-b-0" label={t('Roster import preview rows')}>
            <table className="w-full border-separate border-spacing-0 text-left text-[13px]">
              <thead>
                <tr>
                  {[t('Row'), t('Student ID'), t('Name'), t('Status')].map((h) => (
                    <th key={h} scope="col" className="sticky top-0 z-10 border-b border-line bg-subtle px-4 py-2.5 text-xs font-semibold whitespace-nowrap text-muted">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {importPreview.rows.map((r) => (
                  <tr key={r.rowNumber} className="hover:bg-hover">
                    <td className="border-b border-line px-4 py-2 font-mono text-xs text-faint tabular-nums">{r.rowNumber}</td>
                    <td className="border-b border-line px-4 py-2 font-mono text-xs">{r.studentId || '—'}</td>
                    <td className="border-b border-line px-4 py-2 whitespace-nowrap text-ink">
                      {r.firstName} {r.lastName}
                    </td>
                    <td className="border-b border-line px-4 py-2">
                      {r.status === 'valid' ? (
                        <Badge tone="attained" size="sm">
                          <Check aria-hidden />
                          {t('Valid')}
                        </Badge>
                      ) : (
                        <Badge tone="gap" size="sm" className="max-w-[260px] truncate">
                          {r.issue || r.status}
                        </Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataFrame>
          <div className="flex flex-col-reverse gap-2 border-t border-line px-5 py-3 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setImportPreview(null)}>
              {t('Cancel')}
            </Button>
            <Button
              variant="primary"
              disabled={busy || importPreview.validCount === 0}
              onClick={() => void commitRosterImport()}
            >
              <Check aria-hidden />
              {t('Commit {n} Valid Students', { n: importPreview.validCount })}
            </Button>
          </div>
        </SectionCard>
      )}

      {/* Roster table */}
      <SectionCard
        title={t('Course roster')}
        description={t('{shown} of {total} enrolments shown. Select a row to open the student profile.', {
          shown: filtered.length,
          total: enrolments.length,
        })}
        padded={false}
      >
        {filtered.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<Users />}
              title={t('No students match')}
              description={t('Adjust the search or status filter, or enroll students with the import or manual form.')}
            />
          </div>
        ) : (
          <DataFrame className="max-h-[640px] rounded-none border-0" label={t('Course roster')}>
            <table className="w-full border-separate border-spacing-0 text-left text-[13px]">
              <thead>
                <tr>
                  {[
                    { k: 'id', h: t('Student ID') },
                    { k: 'name', h: t('Student Name') },
                    { k: 'group', h: t('Group') },
                    { k: 'clo', h: t('CLOs Met (Latest)') },
                    { k: 'status', h: t('Status') },
                  ].map((c) => (
                    <th key={c.k} scope="col" className="sticky top-0 z-10 border-b border-line bg-subtle px-4 py-2.5 text-xs font-semibold whitespace-nowrap text-muted">
                      {c.h}
                    </th>
                  ))}
                  <th scope="col" className="sticky top-0 z-10 border-b border-line bg-subtle px-4 py-2.5 text-right text-xs font-semibold whitespace-nowrap text-muted">
                    {t('Profile')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((enrol) => {
                  const stu = studentByUid.get(enrol.studentUserId);
                  const sum = analytics.studentSummaries[enrol.studentUserId];
                  const closList = sum ? Object.values(sum.cloMap) : [];
                  const met = closList.filter((c) => c.meetsThresholdOnLatest === true).length;
                  const assessed = closList.filter((c) => !c.hasInsufficientEvidence).length;
                  const isSel = selectedStudentUid === enrol.studentUserId;
                  const name = stu ? `${stu.firstName} ${stu.lastName}` : enrol.studentId;

                  return (
                    <tr
                      key={enrol.id}
                      onClick={() => setSelectedStudentUid(enrol.studentUserId)}
                      className={cn('cursor-pointer transition-colors', isSel ? 'bg-accent-soft' : 'hover:bg-hover')}
                    >
                      <td className="border-b border-line px-4 py-2.5 font-mono text-xs whitespace-nowrap text-muted">{enrol.studentId}</td>
                      <td className="border-b border-line px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <Initials name={name} />
                          <span className="font-medium whitespace-nowrap text-ink">{name}</span>
                        </div>
                      </td>
                      <td className="border-b border-line px-4 py-2.5 text-xs whitespace-nowrap text-muted">{enrol.groupName || '—'}</td>
                      <td className="border-b border-line px-4 py-2.5 whitespace-nowrap">
                        {enrol.status === 'withdrawn' ? (
                          <span className="text-xs text-faint">{t('Excluded (Withdrawn)')}</span>
                        ) : (
                          <div className="flex min-w-[140px] items-center gap-2.5">
                            <ProgressBar
                              value={met}
                              max={assessed || 1}
                              tone={assessed > 0 && met === assessed ? 'attained' : met === 0 && assessed > 0 ? 'gap' : 'accent'}
                              className="w-16"
                              label={t('{met} / {assessed} assessed', { met, assessed })}
                            />
                            <span className="font-mono text-xs text-ink tabular-nums">{t('{met} / {assessed} assessed', { met, assessed })}</span>
                          </div>
                        )}
                      </td>
                      <td className="border-b border-line px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-2">
                          <Badge tone={ENROLMENT_TONE[enrol.status]} size="sm" className="hidden md:inline-flex">
                            {statusLabel(enrol.status)}
                          </Badge>
                          <SelectField
                            value={enrol.status}
                            aria-label={t('Enrolment status for {name}', { name })}
                            onChange={(e) =>
                              void toggleEnrolmentStatus(
                                enrol,
                                e.target.value as CourseEnrolment['status']
                              )
                            }
                            className="no-print h-8 text-xs"
                          >
                            <option value="active">{t('Active')}</option>
                            <option value="withdrawn">{t('Withdrawn')}</option>
                            <option value="inactive">{t('Inactive')}</option>
                          </SelectField>
                        </div>
                      </td>
                      <td className="border-b border-line px-4 py-2.5 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedStudentUid(enrol.studentUserId);
                          }}
                          className="text-accent-text"
                        >
                          {t('Inspect Profile')}
                          <ChevronRight className="size-4" aria-hidden />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </DataFrame>
        )}
      </SectionCard>

      {/* Individual Student Profile Panel (Section 48) */}
      <DialogRoot
        open={!!selectedSummary}
        onOpenChange={(open) => {
          if (!open) setSelectedStudentUid(null);
        }}
      >
        {selectedSummary && (
          <SheetContent side="right" label={t('Student profile')} className="w-[min(560px,calc(100vw-24px))]!">
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 py-4">
              <div className="flex min-w-0 items-center gap-3">
                <span aria-hidden className="hidden size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-text">
                  <Users className="size-5" />
                </span>
                <div className="min-w-0">
                  <DialogTitle className="m-0 truncate text-base font-semibold text-ink">{selectedSummary.fullName}</DialogTitle>
                  <DialogDescription className="m-0 mt-0.5 truncate font-mono text-xs text-muted">
                    {t('Student ID: {id}', { id: selectedSummary.studentId })}
                    {selectedProfile?.email ? ` • ${selectedProfile.email}` : ''}
                  </DialogDescription>
                </div>
              </div>
              <DialogCloseButton label={t('Close student profile')} />
            </div>

            <div className="scroll-thin flex-1 space-y-6 overflow-y-auto px-5 py-5">
              {/* Assessment History */}
              <section className="space-y-2.5">
                <Overline>{t('Formal Assessment History')}</Overline>
                {selectedSummary.assessmentScores.length === 0 && (
                  <p className="m-0 text-[13px] text-faint">{t('No assessments recorded yet.')}</p>
                )}
                <ul className="m-0 list-none space-y-2 p-0">
                  {selectedSummary.assessmentScores.map((as) => (
                    <li key={as.assessmentId} className="rounded-control border border-line bg-surface px-3.5 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="m-0 truncate text-[13px] font-semibold text-ink">{as.assessmentName}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <Badge tone={as.releaseStatus === 'published' ? 'attained' : 'not-graded'} size="sm">
                              {as.releaseStatus === 'published' ? t('Published') : t('Draft')}
                            </Badge>
                            <span className="text-[11px] text-faint">{t('Week {n}', { n: as.academicWeek })}</span>
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-[13px] font-semibold text-ink tabular-nums">
                          {as.percent !== null
                            ? `${roundDisplay(as.earnedMarks, 1)}/${as.maxMarks} (${roundDisplay(as.percent)}%)`
                            : as.status}
                        </span>
                      </div>
                      {as.percent !== null && (
                        <ProgressBar value={as.percent} className="mt-2.5" label={as.assessmentName} />
                      )}
                    </li>
                  ))}
                </ul>
              </section>

              {/* CLO Evidence Drill-Down */}
              <section className="space-y-2.5">
                <Overline>{t('CLO Performance & Exercise-Level Provenance')}</Overline>
                {Object.values(selectedSummary.cloMap).map((c) => {
                  const open = expandedEvidenceClo === c.cloId;
                  const tone =
                    c.meetsThresholdOnLatest === true ? 'attained' : c.meetsThresholdOnLatest === false ? 'gap' : 'accent';
                  return (
                    <div key={c.cloId} className="overflow-hidden rounded-control border border-line">
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => setExpandedEvidenceClo(open ? null : c.cloId)}
                        className="w-full cursor-pointer space-y-2 px-3.5 py-3 text-left transition-colors hover:bg-hover"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 text-[13px]">
                            <span className="font-mono font-semibold text-accent-text">{c.cloCode}</span>{' '}
                            <span className="text-ink">{c.shortDescription}</span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="font-mono text-[13px] font-semibold text-ink tabular-nums">
                              {c.latestPercent !== null ? `${roundDisplay(c.latestPercent)}%` : t('N/A')}
                            </span>
                            {c.improvementDeltaPoints !== null && (
                              <Badge tone={c.improvementDeltaPoints >= 0 ? 'attained' : 'gap'} size="sm" className="font-mono">
                                {c.improvementDeltaPoints >= 0 ? '+' : ''}
                                {roundDisplay(c.improvementDeltaPoints)} pp
                              </Badge>
                            )}
                            <ChevronDown
                              className={cn('size-4 text-faint transition-transform duration-150', open && 'rotate-180')}
                              aria-hidden
                            />
                          </div>
                        </div>
                        <ProgressBar value={c.latestPercent ?? 0} tone={tone} label={c.cloCode} />
                        <div className="flex flex-wrap gap-1.5">
                          <Badge tone={tone === 'accent' ? 'not-graded' : tone} size="sm">
                            {c.statusLabel}
                          </Badge>
                          {c.hasAllocatedEstimate && (
                            <Badge tone="descriptive" size="sm">{t('Allocated estimate')}</Badge>
                          )}
                          {c.hasGroupEvidence && (
                            <Badge tone="formative" size="sm">{t('Group evidence')}</Badge>
                          )}
                        </div>
                      </button>
                      {open && (
                        <div className="space-y-2.5 border-t border-line bg-subtle px-3.5 py-3 text-[13px]">
                          <p className="m-0 leading-6 text-muted">{c.interpretationNote}</p>
                          <p className="m-0 font-mono text-[11px] text-faint">
                            {t('Latest: {latest} • Cumulative: {cumulative}', {
                              latest: c.latestPercent !== null ? `${roundDisplay(c.latestPercent)}%` : t('N/A'),
                              cumulative: c.cumulativePercent !== null ? `${roundDisplay(c.cumulativePercent)}%` : t('N/A'),
                            })}
                          </p>
                          {c.assessmentHistory.map((h) => (
                            <div key={h.assessmentId} className="space-y-1 border-l-2 border-accent pl-3">
                              <p className="m-0 font-semibold text-ink">
                                {h.assessmentName}: {roundDisplay(h.earnedMarks, 1)}/{roundDisplay(h.maxMarks, 1)} (
                                {roundDisplay(h.percent)}%)
                              </p>
                              {h.contributions.map((ct) => (
                                <p key={ct.itemId} className="m-0 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                                  <span>
                                    {ct.itemLabel}: {roundDisplay(ct.earnedMarks, 1)}/{roundDisplay(ct.maxMarks, 1)}
                                  </span>
                                  <Badge tone={ct.measurementType === 'direct' ? 'accent' : 'descriptive'} size="sm">
                                    {ct.measurementType === 'direct' ? t('Direct') : t('Allocated estimate')}
                                  </Badge>
                                  {ct.groupNote ? <span className="text-faint">— {ct.groupNote}</span> : null}
                                </p>
                              ))}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            </div>
          </SheetContent>
        )}
      </DialogRoot>
    </div>
  );
};
