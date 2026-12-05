import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  FileSpreadsheet,
  Info,
  Plus,
  Printer,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { BrandLogo } from '../BrandLogo';
import { getInstitutionTerminology } from '../../lib/institutionProfile';
import { roundDisplay } from '../../lib/outcomeEngine';
import type {
  CourseAnalyticsSnapshot,
  CourseAssessment,
  CourseRecord,
  ProfessorInterventionLog,
} from '../../types/academic';

interface ReportsTabProps {
  course: CourseRecord;
  assessments: CourseAssessment[];
  analytics: CourseAnalyticsSnapshot;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onUpdateCourse: (
    patch: Partial<CourseRecord>,
    auditCategory: 'syllabus' | 'policy' | 'report',
    auditSummary: string
  ) => Promise<void>;
}

interface ReportCommentary {
  executiveSummary: string;
  keyStrengths: string[];
  learningGaps: string[];
  reassessmentObservations: string[];
  teachingAlignmentNotes: string[];
  recommendedNextActions: string[];
  methodologicalLimitations: string[];
  groundedNotice: string;
}

export const ReportsTab: React.FC<ReportsTabProps> = ({
  course,
  assessments,
  analytics,
  getAuthHeaders,
  onUpdateCourse,
}) => {
  const terms = getInstitutionTerminology(course.institutionType);

  const [anonymized, setAnonymized] = useState(true);
  const [selectedDistAssessmentId, setSelectedDistAssessmentId] = useState<string>(
    analytics.assessmentSummaries[0]?.assessmentId ?? ''
  );
  const [commentary, setCommentary] = useState<ReportCommentary | null>(null);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Add professor intervention state
  const [showAddIntervention, setShowAddIntervention] = useState(false);
  const [intWeek, setIntWeek] = useState<number>(course.currentWeek);
  const [intCloIds, setIntCloIds] = useState<string[]>(course.clos[0] ? [course.clos[0].id] : []);
  const [intDesc, setIntDesc] = useState('');
  const [savingIntervention, setSavingIntervention] = useState(false);

  // Reset course-specific state cleanly when switching courses
  useEffect(() => {
    setCommentary(null);
    setErrorMsg(null);
    setShowAddIntervention(false);
    setIntWeek(course.currentWeek);
    setIntCloIds(course.clos[0] ? [course.clos[0].id] : []);
    setIntDesc('');
    setSelectedDistAssessmentId(analytics.assessmentSummaries[0]?.assessmentId ?? '');
  }, [course.id]);

  // Keep selected distribution assessment valid when assessments change
  useEffect(() => {
    if (
      analytics.assessmentSummaries.length > 0 &&
      !analytics.assessmentSummaries.some((a) => a.assessmentId === selectedDistAssessmentId)
    ) {
      setSelectedDistAssessmentId(analytics.assessmentSummaries[0].assessmentId);
    }
  }, [analytics.assessmentSummaries, selectedDistAssessmentId]);

  const selectedDistSummary =
    analytics.assessmentSummaries.find((a) => a.assessmentId === selectedDistAssessmentId) ??
    analytics.assessmentSummaries[0];

  // NEVER coerce null CLO attainment to 0 — keep null so unassessed CLOs are never plotted as 0% bars
  const cloBarData = useMemo(
    () =>
      analytics.cloSummaries.map((c) => ({
        code: c.cloCode,
        Latest:
          c.latestCohortAttainmentPercent !== null
            ? roundDisplay(c.latestCohortAttainmentPercent)
            : null,
        Cumulative:
          c.cumulativeCohortAttainmentPercent !== null
            ? roundDisplay(c.cumulativeCohortAttainmentPercent)
            : null,
        hasEvidence: c.studentsWithValidEvidence > 0,
      })),
    [analytics.cloSummaries]
  );

  const anyCloHasAttainment = useMemo(
    () => cloBarData.some((d) => d.Latest !== null || d.Cumulative !== null),
    [cloBarData]
  );

  // Build progression chart series across reassessed CLOs
  const trendData = useMemo(() => {
    const assessed = assessments
      .filter((a) =>
        analytics.assessmentSummaries.some((s) => s.assessmentId === a.id && s.assessedStudents > 0)
      )
      .sort((a, b) => a.academicWeek - b.academicWeek);

    return assessed.map((a) => {
      const row: Record<string, string | number | null> = {
        name: `${a.name} (Wk ${a.academicWeek})`,
      };
      for (const clo of analytics.cloSummaries) {
        const pt = clo.assessmentTrend.find((t) => t.assessmentId === a.id);
        row[clo.cloCode] = pt ? roundDisplay(pt.averagePercent) : null;
      }
      return row;
    });
  }, [assessments, analytics]);

  const trendCloCodes = useMemo(
    () => analytics.cloSummaries.filter((c) => c.assessmentTrend.length >= 2).map((c) => c.cloCode),
    [analytics.cloSummaries]
  );

  const studentsWithGaps = useMemo(
    () =>
      Object.values(analytics.studentSummaries)
        .filter((s) => s.enrolmentStatus === 'active')
        .map((s) => {
          const gapClos = Object.values(s.cloMap)
            .filter((c) => c.meetsThresholdOnLatest === false)
            .map(
              (c) =>
                `${c.cloCode} (${c.latestPercent !== null ? `${roundDisplay(c.latestPercent)}%` : '—'})`
            );
          const missingCount = Object.values(s.cloMap).filter((c) => c.hasInsufficientEvidence).length;
          return { ...s, gapClos, missingCount };
        })
        .filter((s) => s.gapClos.length > 0 || s.missingCount === course.clos.length),
    [analytics.studentSummaries, course.clos.length]
  );

  const handleGenerateCommentary = async () => {
    setGeneratingAi(true);
    setErrorMsg(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/academic/courses/${course.id}/reports/commentary`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate grounded commentary.');
      }
      setCommentary(data.commentary as ReportCommentary);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate AI commentary.');
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleExportExcel = async () => {
    setExportingXlsx(true);
    setErrorMsg(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/academic/courses/${course.id}/reports/export.xlsx?anonymized=${anonymized ? 'true' : 'false'}`,
        { headers }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Excel export failed.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ConceptLens_${course.courseCode.replace(/\s+/g, '_')}_Report_${
        anonymized ? 'Anonymized' : 'Internal'
      }.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to export Excel workbook.');
    } finally {
      setExportingXlsx(false);
    }
  };

  const handleAddIntervention = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!intDesc.trim()) return;
    setSavingIntervention(true);
    setErrorMsg(null);
    try {
      const newEntry: ProfessorInterventionLog = {
        id: `int_${Date.now()}`,
        courseId: course.id,
        cloIds: intCloIds.length > 0 ? intCloIds : [course.clos[0]?.id ?? 'CLO1'],
        academicWeek: intWeek,
        date: new Date().toISOString().slice(0, 10),
        description: intDesc.trim(),
        recordedBy: course.ownerName,
      };
      await onUpdateCourse(
        { interventions: [...course.interventions, newEntry] },
        'report',
        `Logged pedagogical intervention in Week ${intWeek} targeting ${newEntry.cloIds.join(', ')}.`
      );
      setIntDesc('');
      setShowAddIntervention(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save intervention log.');
    } finally {
      setSavingIntervention(false);
    }
  };

  const lineColors = ['#0D9488', '#6366F1', '#D97706', '#E11D48', '#2563EB'];
  const institutionMetaLine = [
    course.institutionName,
    course.faculty,
    course.department,
    course.programme,
  ]
    .filter((x) => Boolean(x && x.trim()))
    .join(' · ');

  return (
    <div className="space-y-6">
      {/* Top Action Controls — hidden in Print/PDF */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <input
              type="checkbox"
              checked={anonymized}
              onChange={(e) => setAnonymized(e.target.checked)}
              className="rounded border-slate-300 text-teal-600"
            />
            <ShieldCheck className="h-4 w-4 text-teal-600" />
            Anonymized / Aggregate-Only Report
          </label>
          <span className="text-xs text-slate-500">
            {anonymized
              ? 'Safe for departmental/institutional sharing — zero student names or IDs.'
              : `Internal ${terms.educatorSingular.toLowerCase()} copy — includes student-level attention appendix.`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={generatingAi}
            onClick={() => void handleGenerateCommentary()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-900 hover:bg-teal-100 disabled:opacity-50 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-200 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {generatingAi ? 'Generating Grounded Commentary…' : 'AI Grounded Commentary'}
          </button>

          <button
            type="button"
            disabled={exportingXlsx}
            onClick={() => void handleExportExcel()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
            {exportingXlsx ? 'Exporting…' : 'Export Excel (.xlsx)'}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-950 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-900 dark:bg-indigo-600 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / Save PDF
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="no-print rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
        >
          {errorMsg}
        </div>
      )}

      {/* Printable Report Surface */}
      <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-8">
        {/* Institutional Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
          <div>
            <BrandLogo variant="horizontal" size="sm" />
            <h2 className="mt-3 text-xl font-bold text-slate-900 dark:text-white">
              {terms.courseSingular} {terms.outcomeSingular} Assessment Report
            </h2>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
              {course.courseCode} — {course.courseTitle} (
              {[course.academicTerm, course.section, course.gradeLevel]
                .filter(Boolean)
                .join(' · ')}
              )
            </p>
            {institutionMetaLine && (
              <p className="text-xs text-slate-500">{institutionMetaLine}</p>
            )}
          </div>
          <div className="text-right text-xs text-slate-600 dark:text-slate-400">
            <div className="font-semibold text-slate-900 dark:text-white">
              {anonymized ? 'ANONYMIZED AGGREGATE REPORT' : `INTERNAL ${terms.educatorSingular.toUpperCase()} COPY`}
            </div>
            <div>Instructor: {course.ownerName}</div>
            <div>
              Academic Progress: Week {course.currentWeek} of {course.totalWeeks}
            </div>
            <div>Attainment Policy v{course.attainmentPolicy.version}</div>
            <div>Generated: {new Date(analytics.computedAt).toLocaleDateString()}</div>
          </div>
        </div>

        {/* Section 1: Course & Teaching Coverage Summary */}
        <section className="print-break-inside-avoid">
          <h3 className="text-sm font-bold uppercase tracking-wide text-indigo-950 dark:text-indigo-300">
            1. Enrolment &amp; Teaching Coverage Overview
          </h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
              <div className="text-xs text-slate-500">Active Enrolment</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {analytics.activeEnrolledCount}
              </div>
              <div className="text-[11px] text-slate-500">
                {analytics.withdrawnCount} withdrawn · {analytics.totalEnrolledAll} total registered
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
              <div className="text-xs text-slate-500">
                Teaching Coverage (Week {course.currentWeek})
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {analytics.completedChaptersByCurrentWeek}/{analytics.scheduledChaptersByCurrentWeek}
              </div>
              <div className="text-[11px] text-slate-500">
                {analytics.completedChaptersTotal}/{analytics.totalChapters} total chapters completed
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
              <div className="text-xs text-slate-500">{terms.outcomeCodePrefix}s Assessed</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {analytics.cloSummaries.filter((c) => c.studentsWithValidEvidence > 0).length}/
                {analytics.cloSummaries.length}
              </div>
              <div className="text-[11px] text-slate-500">
                {analytics.cloSummaries.filter((c) => c.statusCode === 'taught_not_assessed').length}{' '}
                taught without assessment evidence
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
              <div className="text-xs text-slate-500">
                {terms.outcomeCodePrefix}s Meeting Cohort Target
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-teal-700 dark:text-teal-300">
                {
                  analytics.cloSummaries.filter(
                    (c) =>
                      c.statusCode === 'target_met_latest' ||
                      c.statusCode === 'cumulative_target_met' ||
                      c.statusCode === 'improvement_observed'
                  ).length
                }
              </div>
              <div className="text-[11px] text-slate-500">
                Target: {course.attainmentPolicy.cohortTargetPercent ?? '—'}% of assessed students ≥{' '}
                {course.attainmentPolicy.individualThresholdPercent ?? '—'}%
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: CLO Attainment Chart & Table */}
        <section className="print-break-inside-avoid">
          <h3 className="text-sm font-bold uppercase tracking-wide text-indigo-950 dark:text-indigo-300">
            2. {terms.outcomePlural} Attainment
          </h3>
          {!anyCloHasAttainment ? (
            <div className="mt-3 flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
              No graded {terms.outcomeCodePrefix} attainment evidence is available yet (or individual threshold is unset).
              Unassessed outcomes are never plotted as 0%.
            </div>
          ) : (
            <div className="mt-3 h-72 w-full rounded-xl border border-slate-200 bg-slate-50/40 p-3 dark:border-slate-800 dark:bg-slate-950/30">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={cloBarData} margin={{ top: 12, right: 48, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.35} />
                  <XAxis dataKey="code" tick={{ fontSize: 12 }} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 12 }} />
                  <Tooltip
                    formatter={(val) =>
                      val !== null && val !== undefined ? `${val}%` : 'Not yet assessed'
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {course.attainmentPolicy.cohortTargetPercent !== null && (
                    <ReferenceLine
                      y={course.attainmentPolicy.cohortTargetPercent}
                      stroke="#E11D48"
                      strokeDasharray="4 4"
                      label={{
                        value: `Target ${course.attainmentPolicy.cohortTargetPercent}%`,
                        position: 'right',
                        fontSize: 11,
                        fill: '#E11D48',
                      }}
                    />
                  )}
                  <Bar
                    dataKey="Latest"
                    name="Latest Attainment (%)"
                    fill="#0D9488"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="Cumulative"
                    name="Cumulative Attainment (%)"
                    fill="#6366F1"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
                  <th className="px-3 py-2 font-semibold">{terms.outcomeCodePrefix}</th>
                  <th className="px-3 py-2 font-semibold">Short Description</th>
                  <th className="px-3 py-2 text-center font-semibold">Assessed / Active</th>
                  <th className="px-3 py-2 text-right font-semibold">Latest Attainment</th>
                  <th className="px-3 py-2 text-right font-semibold">Cumulative</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {analytics.cloSummaries.map((c) => (
                  <tr key={c.cloId}>
                    <td className="px-3 py-2 font-bold text-indigo-950 dark:text-indigo-300">
                      {c.cloCode}
                    </td>
                    <td className="px-3 py-2 text-slate-700 dark:text-slate-300">
                      {c.shortDescription}
                    </td>
                    <td className="px-3 py-2 text-center tabular-nums">
                      {c.studentsWithValidEvidence} / {c.totalEnrolledActive}
                      {c.studentsAbsentCount > 0 ? ` (${c.studentsAbsentCount} abs)` : ''}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">
                      {c.latestCohortAttainmentPercent !== null
                        ? `${roundDisplay(c.latestCohortAttainmentPercent)}%`
                        : '—'}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {c.cumulativeCohortAttainmentPercent !== null
                        ? `${roundDisplay(c.cumulativeCohortAttainmentPercent)}%`
                        : '—'}
                    </td>
                    <td className="px-3 py-2 font-medium">{c.statusLabel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 3: Assessments & Score Distribution + Reassessment Progression */}
        <section className="grid gap-6 lg:grid-cols-2 print-break-inside-avoid">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold uppercase tracking-wide text-indigo-950 dark:text-indigo-300">
                3. Assessment Score Distribution
              </h3>
              {analytics.assessmentSummaries.length > 0 && (
                <select
                  value={selectedDistSummary?.assessmentId ?? ''}
                  onChange={(e) => setSelectedDistAssessmentId(e.target.value)}
                  className="no-print rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {analytics.assessmentSummaries.map((a) => (
                    <option key={a.assessmentId} value={a.assessmentId}>
                      {a.name} (W{a.academicWeek})
                    </option>
                  ))}
                </select>
              )}
            </div>
            {!selectedDistSummary ? (
              <div className="mt-2 flex h-56 items-center justify-center rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-slate-700">
                No assessments configured yet for this {terms.courseSingular.toLowerCase()}.
              </div>
            ) : selectedDistSummary.assessedStudents === 0 ? (
              <div className="mt-2 flex h-56 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-slate-700">
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  0 Graded Students on {selectedDistSummary.name}
                </p>
                <p className="mt-1 max-w-xs">
                  Enter or import student marks in the Assessments tab to plot the score histogram
                  {selectedDistSummary.absentStudents > 0
                    ? ` (${selectedDistSummary.absentStudents} marked absent)`
                    : ''}.
                </p>
              </div>
            ) : (
              <>
                <div className="mt-2 h-56 w-full rounded-xl border border-slate-200 bg-slate-50/40 p-3 dark:border-slate-800 dark:bg-slate-950/30">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={selectedDistSummary.distributionBuckets}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.35} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="count" name="Students" fill="#6366F1" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-400">
                  <span>
                    Assessed: <strong>{selectedDistSummary.assessedStudents}</strong>
                  </span>
                  <span>
                    Absent: <strong>{selectedDistSummary.absentStudents}</strong>
                  </span>
                  <span>
                    Mean:{' '}
                    <strong>
                      {selectedDistSummary.averagePercent !== null
                        ? `${roundDisplay(selectedDistSummary.averagePercent)}%`
                        : '—'}
                    </strong>
                  </span>
                  <span>
                    Median:{' '}
                    <strong>
                      {selectedDistSummary.medianPercent !== null
                        ? `${roundDisplay(selectedDistSummary.medianPercent)}%`
                        : '—'}
                    </strong>
                  </span>
                </div>
              </>
            )}
          </div>

          <div>
            <h3 className="text-sm font-bold uppercase tracking-wide text-indigo-950 dark:text-indigo-300">
              4. Reassessment Progression Over Time
            </h3>
            {trendCloCodes.length === 0 ? (
              <div className="mt-2 flex h-56 items-center justify-center rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-slate-700">
                Reassess a {terms.outcomeCodePrefix} across two or more graded assessments to visualize cohort
                progression over time.
              </div>
            ) : (
              <div className="mt-2 h-56 w-full rounded-xl border border-slate-200 bg-slate-50/40 p-3 dark:border-slate-800 dark:bg-slate-950/30">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendData} margin={{ top: 10, right: 24, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.35} />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                    <Tooltip
                      formatter={(val) => (val !== null && val !== undefined ? `${val}%` : '—')}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    {trendCloCodes.map((code, idx) => (
                      <Line
                        key={code}
                        type="monotone"
                        dataKey={code}
                        name={`${code} Avg %`}
                        stroke={lineColors[idx % lineColors.length]}
                        strokeWidth={2.5}
                        dot={{ r: 4 }}
                        connectNulls
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </section>

        {/* Section 5: Recorded Pedagogical Interventions */}
        <section className="print-break-inside-avoid">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold uppercase tracking-wide text-indigo-950 dark:text-indigo-300">
              5. Recorded {terms.educatorSingular} Interventions &amp; Continuous Improvement Log
            </h3>
            <button
              type="button"
              onClick={() => setShowAddIntervention((v) => !v)}
              className="no-print inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Log Intervention
            </button>
          </div>

          {showAddIntervention && (
            <form
              onSubmit={(e) => void handleAddIntervention(e)}
              className="no-print mt-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 dark:border-indigo-900 dark:bg-indigo-950/20"
            >
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Academic Week
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={course.totalWeeks}
                    value={intWeek}
                    onChange={(e) => setIntWeek(Number(e.target.value) || 1)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Target {terms.outcomeCodePrefix}s
                  </label>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {course.clos.map((c) => {
                      const active = intCloIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            setIntCloIds((prev) =>
                              active ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                            )
                          }
                          className={`rounded-md px-2 py-1 text-xs font-medium cursor-pointer ${
                            active
                              ? 'bg-indigo-950 text-white dark:bg-indigo-600'
                              : 'bg-white text-slate-700 ring-1 ring-slate-300 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
                          }`}
                        >
                          {c.code}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
              <div className="mt-3">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Intervention Description (action taken after observing gaps)
                </label>
                <textarea
                  rows={2}
                  required
                  value={intDesc}
                  onChange={(e) => setIntDesc(e.target.value)}
                  placeholder="e.g., Conducted dedicated workshop on key problem areas prior to reassessment."
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="mt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddIntervention(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1 text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingIntervention}
                  className="rounded-lg bg-indigo-950 dark:bg-indigo-600 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                >
                  {savingIntervention ? 'Saving…' : 'Save Intervention'}
                </button>
              </div>
            </form>
          )}

          <div className="mt-3 space-y-2">
            {course.interventions.length === 0 ? (
              <p className="text-xs text-slate-500">No pedagogical interventions recorded yet.</p>
            ) : (
              course.interventions.map((inv) => (
                <div
                  key={inv.id}
                  className="rounded-lg border border-slate-200 bg-slate-50/60 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/40"
                >
                  <div className="flex flex-wrap items-center gap-2 font-semibold text-slate-900 dark:text-white">
                    <span>Week {inv.academicWeek}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-teal-700 dark:text-teal-300">
                      Targets: {inv.cloIds.join(', ')}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-normal text-slate-500">{inv.date}</span>
                  </div>
                  <p className="mt-1 text-slate-700 dark:text-slate-300">{inv.description}</p>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Section 6: Grounded AI Commentary (when generated) */}
        {commentary && (
          <section className="print-break-inside-avoid rounded-xl border border-teal-200 bg-teal-50/40 p-5 dark:border-teal-900 dark:bg-teal-950/20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold uppercase tracking-wide text-teal-900 dark:text-teal-200">
                6. Grounded Analytical Commentary (AI Draft — {terms.educatorSingular} Review Required)
              </h3>
              <span className="rounded bg-teal-100 px-2 py-0.5 text-[11px] font-medium text-teal-800 dark:bg-teal-900/50 dark:text-teal-200">
                Generated from anonymized aggregate statistics only
              </span>
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
              {commentary.executiveSummary}
            </p>
            <div className="mt-4 grid gap-4 md:grid-cols-2 text-xs">
              <div>
                <h4 className="font-semibold text-emerald-800 dark:text-emerald-300">Key Strengths</h4>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-700 dark:text-slate-300">
                  {(commentary.keyStrengths || []).map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="font-semibold text-rose-800 dark:text-rose-300">Identified Learning Gaps</h4>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-700 dark:text-slate-300">
                  {(commentary.learningGaps || []).map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="font-semibold text-indigo-900 dark:text-indigo-300">
                  Reassessment &amp; Teaching Alignment Notes
                </h4>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-700 dark:text-slate-300">
                  {[
                    ...(commentary.reassessmentObservations || []),
                    ...(commentary.teachingAlignmentNotes || []),
                  ].map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="font-semibold text-teal-900 dark:text-teal-300">Recommended Next Actions</h4>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-700 dark:text-slate-300">
                  {(commentary.recommendedNextActions || []).map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
            </div>
            {commentary.groundedNotice && (
              <p className="mt-3 text-[11px] italic text-slate-500">{commentary.groundedNotice}</p>
            )}
          </section>
        )}

        {/* Section 7: Methodology & Limitations Disclosure */}
        <section className="print-break-inside-avoid rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
          <div className="flex items-center gap-1.5 font-bold uppercase tracking-wide text-slate-800 dark:text-slate-200">
            <Info className="h-4 w-4 text-indigo-700 dark:text-indigo-400" />
            Methodology &amp; Limitations Disclosure
          </div>
          <ul className="mt-2 list-disc space-y-1 pl-5 leading-relaxed">
            <li>
              <strong>Deterministic Attainment Calculation:</strong> All percentages are computed directly
              from educator-entered exercise-level marks and approved Exercise × {terms.outcomeCodePrefix} allocations.
              Multi-outcome items enforce allocated max marks ≤ item max marks to prevent double counting.
            </li>
            <li>
              <strong>Thresholds &amp; Denominators:</strong> Individual mastery threshold is{' '}
              {course.attainmentPolicy.individualThresholdPercent !== null
                ? `${course.attainmentPolicy.individualThresholdPercent}% (${course.attainmentPolicy.individualThresholdSource})`
                : 'unset (descriptive reporting only)'}
              ; cohort target is{' '}
              {course.attainmentPolicy.cohortTargetPercent !== null
                ? `${course.attainmentPolicy.cohortTargetPercent}%`
                : 'unset'}
              . Withdrawn students ({analytics.withdrawnCount}) are excluded from active mastery denominators.
              Unassessed outcomes remain null and are never plotted as 0%.
            </li>
            <li>
              <strong>Formative Separation:</strong> Live diagnostic classroom quizzes are strictly formative
              and excluded from summative {terms.outcomeCodePrefix} calculations unless explicitly enabled in Attainment Policy.
            </li>
            <li>
              <strong>{terms.programmeOutcomeLabel}:</strong>{' '}
              {course.attainmentPolicy.programmeAggregationConfigured
                ? 'Contributions follow the configured institutional aggregation rule.'
                : `Contributions to ${terms.programmeOutcomeLabel} are presented transparently by linked ${terms.outcomeCodePrefix} without fabricating an official cross-course compliance score.`}
            </li>
          </ul>
        </section>

        {/* Internal Appendix — ONLY rendered when Anonymized is OFF */}
        {!anonymized && (
          <section className="print-break-inside-avoid rounded-xl border border-rose-200 bg-rose-50/30 p-4 dark:border-rose-900/50 dark:bg-rose-950/10">
            <h3 className="text-sm font-bold uppercase tracking-wide text-rose-900 dark:text-rose-200">
              Internal {terms.educatorSingular} Appendix — Active Students Requiring Follow-Up ({studentsWithGaps.length})
            </h3>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              Confidential academic advising reference. Enable Anonymized Mode before sharing externally.
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-rose-200 dark:border-rose-900/50">
                    <th className="py-1.5 pr-3 font-semibold">{terms.studentIdLabel}</th>
                    <th className="py-1.5 pr-3 font-semibold">Name</th>
                    <th className="py-1.5 pr-3 font-semibold">
                      {terms.outcomeCodePrefix}s Below Threshold (Latest)
                    </th>
                    <th className="py-1.5 font-semibold">Missing {terms.outcomeCodePrefix} Evidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rose-100 dark:divide-rose-900/30">
                  {studentsWithGaps.map((s) => (
                    <tr key={s.studentUserId}>
                      <td className="py-1.5 pr-3 font-mono">{s.studentId}</td>
                      <td className="py-1.5 pr-3 font-medium">{s.fullName}</td>
                      <td className="py-1.5 pr-3 text-rose-800 dark:text-rose-300">
                        {s.gapClos.length > 0 ? s.gapClos.join(', ') : 'None recorded'}
                      </td>
                      <td className="py-1.5">
                        {s.missingCount} / {course.clos.length} {terms.outcomeCodePrefix}s
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
