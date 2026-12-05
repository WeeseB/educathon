import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Download,
  FileCheck2,
  Layers,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import { getInstitutionTerminology } from '../../lib/institutionProfile';
import { roundDisplay } from '../../lib/outcomeEngine';
import type {
  AcademicTermStructure,
  InstitutionalAnalyticsOverview,
  InstitutionType,
} from '../../types/rbac';

interface InstitutionalAnalyticsTabProps {
  institutionId: string;
  institutionName?: string;
  institutionType?: InstitutionType;
  termStructure?: AcademicTermStructure;
  getAuthHeaders: () => Promise<Record<string, string>>;
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const InstitutionalAnalyticsTab: React.FC<InstitutionalAnalyticsTabProps> = ({
  institutionId,
  institutionName,
  institutionType,
  termStructure,
  getAuthHeaders,
}) => {
  const [overview, setOverview] = useState<InstitutionalAnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [complianceFilter, setComplianceFilter] = useState<
    'all' | 'pending_syllabus' | 'no_assessments' | 'below_target'
  >('all');

  const resolvedType = overview?.institution?.institutionType ?? institutionType;
  const resolvedTerm = overview?.institution?.termStructure ?? termStructure;
  const term = useMemo(
    () => getInstitutionTerminology(resolvedType, resolvedTerm),
    [resolvedType, resolvedTerm]
  );

  const loadAnalytics = useCallback(async () => {
    if (!institutionId) return;
    setLoading(true);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/admin/institutions/${institutionId}/analytics`, {
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Unable to load institutional compliance analytics.');
      }
      const payload = (data.analytics ?? data.overview ?? data) as InstitutionalAnalyticsOverview;
      setOverview(payload);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load institutional compliance analytics.'
      );
    } finally {
      setLoading(false);
    }
  }, [institutionId, getAuthHeaders]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const filteredCourseRollups = useMemo(() => {
    const list = overview?.courseRollups ?? [];
    const q = search.trim().toLowerCase();
    return list
      .filter((row) => {
        if (complianceFilter === 'pending_syllabus') return !row.syllabusApproved;
        if (complianceFilter === 'no_assessments') {
          return row.publishedAssessmentsCount + row.draftAssessmentsCount === 0;
        }
        if (complianceFilter === 'below_target') return row.closBelowTarget > 0;
        return true;
      })
      .filter((row) => {
        if (!q) return true;
        return (
          row.courseCode.toLowerCase().includes(q) ||
          row.courseTitle.toLowerCase().includes(q) ||
          row.ownerName.toLowerCase().includes(q) ||
          row.academicTerm.toLowerCase().includes(q) ||
          (row.gradeLevel || '').toLowerCase().includes(q)
        );
      });
  }, [overview?.courseRollups, search, complianceFilter]);

  const handleExportCsv = () => {
    if (!overview) return;
    const shortCode = overview.institution?.shortCode || 'INST';
    const lines: string[] = [];

    lines.push(
      [
        `${term.courseSingular} Code`,
        `${term.courseSingular} Title`,
        'Term',
        'Section',
        'Grade Level',
        term.educatorSingular,
        'Co-Educators / TAs',
        'Active Students',
        `${term.syllabusLabel} Approved`,
        'Published Assessments',
        'Draft Assessments',
        `Total ${term.outcomeCodePrefix}s`,
        `Assessed ${term.outcomeCodePrefix}s`,
        `${term.outcomeCodePrefix}s Meeting Target`,
        `${term.outcomeCodePrefix}s Below Target`,
        `Avg Latest ${term.outcomeCodePrefix} %`,
      ]
        .map(escapeCsvCell)
        .join(',')
    );

    for (const c of overview.courseRollups) {
      lines.push(
        [
          c.courseCode,
          c.courseTitle,
          c.academicTerm,
          c.section,
          c.gradeLevel || '',
          c.ownerName,
          c.collaboratorCount,
          c.activeStudents,
          c.syllabusApproved ? 'Yes' : 'No',
          c.publishedAssessmentsCount,
          c.draftAssessmentsCount,
          c.totalClos,
          c.assessedClos,
          c.closMeetingTarget,
          c.closBelowTarget,
          c.averageLatestCloPercent !== null ? roundDisplay(c.averageLatestCloPercent, 1) : '',
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }

    if (overview.programmeOutcomeRollups.length > 0) {
      lines.push('');
      lines.push(
        [
          `${term.programmeOutcomeShort} Code`,
          'Outcome Group',
          'Official Wording',
          `Contributing ${term.coursePlural}`,
          `Assessed Linked ${term.outcomeCodePrefix}s`,
          'Avg Cohort Attainment %',
        ]
          .map(escapeCsvCell)
          .join(',')
      );
      for (const p of overview.programmeOutcomeRollups) {
        lines.push(
          [
            p.displayCode,
            p.groupName,
            p.officialWording,
            p.contributingCoursesCount,
            p.assessedClosCount,
            p.averageCohortAttainmentPercent !== null
              ? roundDisplay(p.averageCohortAttainmentPercent, 1)
              : '',
          ]
            .map(escapeCsvCell)
            .join(',')
        );
      }
    }

    const csvContent = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ConceptLens_${shortCode}_Outcomes_Compliance.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>
              Institutional Outcomes &amp; {term.syllabusLabel} Compliance
            </span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Read-only leadership &amp; quality assurance rollup across{' '}
            <strong>{overview?.institution?.name || institutionName || 'institution'}</strong>.
            Missing evidence is never fabricated as 0%.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            disabled={!overview}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Compliance CSV</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200 flex items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            className="font-semibold underline shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !overview && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-10 text-center text-sm text-slate-500">
          Computing institutional compliance &amp; outcome mastery rollups…
        </div>
      )}

      {overview && (
        <>
          {/* 5 Institutional KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <BookOpen className="w-3.5 h-3.5 text-indigo-600" />
                <span>Total {term.coursePlural}</span>
              </div>
              <div className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {overview.totalCourses}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">Active academic offerings</div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <FileCheck2 className="w-3.5 h-3.5 text-teal-600" />
                <span>Approved {term.syllabusLabel}s</span>
              </div>
              <div className="mt-1.5 font-display text-2xl font-bold tabular-nums text-teal-700 dark:text-teal-400">
                {overview.coursesWithApprovedSyllabus} / {overview.totalCourses}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">Official wording verified</div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <Layers className="w-3.5 h-3.5 text-indigo-600" />
                <span>Aligned Assessments</span>
              </div>
              <div className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {overview.coursesWithAlignedAssessments} / {overview.totalCourses}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                With mapped {term.outcomeCodePrefix} exercises
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                <span>Published Grades</span>
              </div>
              <div className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {overview.coursesWithPublishedGrades} / {overview.totalCourses}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">Released to student portals</div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 col-span-2 sm:col-span-1">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <Users className="w-3.5 h-3.5 text-indigo-600" />
                <span>Active Students</span>
              </div>
              <div className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {overview.totalActiveStudents}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">Enrolled across {term.coursePlural.toLowerCase()}</div>
            </div>
          </div>

          {/* Course / Class Compliance & Outcome Mastery Table */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  {term.courseSingular} Compliance &amp; Outcome Mastery Matrix
                </h3>
                <p className="text-xs text-slate-500">
                  Overview of {term.syllabusLabel.toLowerCase()} approval, assessment publishing,
                  and {term.outcomeCodePrefix} attainment per {term.courseSingular.toLowerCase()}.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 no-print">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    aria-label={`Search ${term.coursePlural.toLowerCase()}`}
                    placeholder={`Search ${term.courseSingular.toLowerCase()} or ${term.educatorSingular.toLowerCase()}…`}
                    className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs w-52"
                  />
                </div>

                <select
                  aria-label="Filter compliance status"
                  value={complianceFilter}
                  onChange={(e) =>
                    setComplianceFilter(
                      e.target.value as
                        | 'all'
                        | 'pending_syllabus'
                        | 'no_assessments'
                        | 'below_target'
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  <option value="all">All {term.coursePlural}</option>
                  <option value="pending_syllabus">Pending {term.syllabusLabel}</option>
                  <option value="no_assessments">No Assessments Yet</option>
                  <option value="below_target">Has {term.outcomeCodePrefix}s Below Target</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3 font-semibold">{term.courseSingular}</th>
                    <th className="px-4 py-3 font-semibold">{term.educatorSingular}</th>
                    <th className="px-4 py-3 font-semibold">Students</th>
                    <th className="px-4 py-3 font-semibold">{term.syllabusLabel}</th>
                    <th className="px-4 py-3 font-semibold">Assessments</th>
                    <th className="px-4 py-3 font-semibold">{term.outcomeCodePrefix} Mastery</th>
                    <th className="px-4 py-3 font-semibold text-right">Avg Latest %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredCourseRollups.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-500">
                        No {term.coursePlural.toLowerCase()} match the selected filter.
                      </td>
                    </tr>
                  ) : (
                    filteredCourseRollups.map((row) => (
                      <tr
                        key={row.courseId}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                      >
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            <span className="font-mono text-indigo-700 dark:text-indigo-400">
                              {row.courseCode}
                            </span>{' '}
                            — {row.courseTitle}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {row.academicTerm} · {row.section}
                            {row.gradeLevel ? ` · ${row.gradeLevel}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {row.ownerName}
                          </div>
                          {row.collaboratorCount > 0 && (
                            <div className="text-[11px] text-slate-500">
                              +{row.collaboratorCount} co-educator / TA
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums">
                          {row.activeStudents}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {row.syllabusApproved ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 font-semibold text-[11px]">
                              <CheckCircle2 className="w-3 h-3" /> Approved
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 font-semibold text-[11px]">
                              <AlertTriangle className="w-3 h-3" /> Draft
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs font-mono tabular-nums">
                          <span className="text-teal-700 dark:text-teal-400 font-semibold">
                            {row.publishedAssessmentsCount} pub
                          </span>
                          {row.draftAssessmentsCount > 0 && (
                            <span className="text-slate-500">
                              {' '}
                              · {row.draftAssessmentsCount} draft
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                            {row.assessedClos} / {row.totalClos} assessed
                          </div>
                          <div className="text-[11px]">
                            <span className="text-teal-700 dark:text-teal-400 font-medium">
                              {row.closMeetingTarget} met
                            </span>
                            {row.closBelowTarget > 0 && (
                              <span className="text-amber-700 dark:text-amber-400 font-medium">
                                {' '}
                                · {row.closBelowTarget} below target
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs font-bold tabular-nums">
                          {row.averageLatestCloPercent !== null
                            ? `${roundDisplay(row.averageLatestCloPercent, 1)}%`
                            : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Cross-Course Programme Outcome / Competency Standard Rollups */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Cross-{term.courseSingular} {term.programmeOutcomeLabel} Rollups
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Aggregated cohort evidence across approved {term.outcomeCodePrefix} alignments.
                Standards without assessed outcomes remain marked as awaiting evidence.
              </p>
            </div>

            {overview.programmeOutcomeRollups.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No {term.programmeOutcomeLabel.toLowerCase()} alignments have been configured across{' '}
                {term.coursePlural.toLowerCase()} yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {overview.programmeOutcomeRollups.map((po, idx) => (
                  <div
                    key={`${po.groupName}-${po.displayCode}-${idx}`}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300">
                          {po.displayCode}
                        </span>
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                          {po.groupName}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          • {po.contributingCoursesCount}{' '}
                          {po.contributingCoursesCount === 1
                            ? term.courseSingular.toLowerCase()
                            : term.coursePlural.toLowerCase()}{' '}
                          • {po.assessedClosCount} assessed {term.outcomeCodePrefix}s
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        {po.officialWording}
                      </p>
                    </div>

                    <div className="sm:w-44 shrink-0 sm:text-right space-y-1">
                      {po.averageCohortAttainmentPercent !== null ? (
                        <>
                          <div className="font-mono text-sm font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                            {roundDisplay(po.averageCohortAttainmentPercent, 1)}% avg attainment
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-teal-600"
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.max(0, po.averageCohortAttainmentPercent)
                                )}%`,
                              }}
                            />
                          </div>
                        </>
                      ) : (
                        <span className="inline-block text-[11px] font-medium px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                          Awaiting released evidence
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
