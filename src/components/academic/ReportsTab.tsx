import React, { useMemo, useState } from 'react';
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
  AlertTriangle,
  FileSpreadsheet,
  Info,
  Lock,
  Plus,
  Printer,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { BrandLogo } from '../BrandLogo';
import { roundDisplay } from '../../lib/outcomeEngine';
import type {
  CourseAnalyticsSnapshot,
  CourseAssessment,
  CourseRecord,
  ProfessorInterventionLog,
} from '../../types/academic';
import { tooltipStyle, useChartTheme } from '../../design/chartTheme';
import { cloStatusTone } from '../../design/academic';
import { Callout, DataFrame, SelectField, Switch, cn } from '../../design/components';
import { Badge } from '../../design/ui/Badge';
import { Button } from '../../design/ui/Button';
import { Input, Textarea } from '../../design/ui/Input';
import { useT } from '../../i18n/t';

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
  const t = useT();
  const chart = useChartTheme();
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
  const [intCloIds, setIntCloIds] = useState<string[]>(course.clos[1] ? [course.clos[1].id] : []);
  const [intDesc, setIntDesc] = useState('');
  const [savingIntervention, setSavingIntervention] = useState(false);

  const selectedDistSummary =
    analytics.assessmentSummaries.find((a) => a.assessmentId === selectedDistAssessmentId) ??
    analytics.assessmentSummaries[0];

  const cloBarData = useMemo(
    () =>
      analytics.cloSummaries.map((c) => ({
        code: c.cloCode,
        latest:
          c.latestCohortAttainmentPercent !== null ? roundDisplay(c.latestCohortAttainmentPercent) : 0,
        cumulative:
          c.cumulativeCohortAttainmentPercent !== null
            ? roundDisplay(c.cumulativeCohortAttainmentPercent)
            : 0,
        hasEvidence: c.studentsWithValidEvidence > 0,
      })),
    [analytics.cloSummaries]
  );

  // Build progression chart series across reassessed CLOs
  const trendData = useMemo(() => {
    const assessed = assessments
      .filter((a) => analytics.assessmentSummaries.some((s) => s.assessmentId === a.id && s.assessedStudents > 0))
      .sort((a, b) => a.academicWeek - b.academicWeek);

    return assessed.map((a) => {
      const row: Record<string, string | number | null> = {
        name: `${a.name} (Wk ${a.academicWeek})`,
      };
      for (const clo of analytics.cloSummaries) {
        const pt = clo.assessmentTrend.find((tp) => tp.assessmentId === a.id);
        if (pt) {
          row[clo.cloCode] = roundDisplay(pt.averagePercent);
        }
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
            .map((c) => `${c.cloCode} (${c.latestPercent !== null ? `${roundDisplay(c.latestPercent)}%` : '—'})`);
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
    } finally {
      setSavingIntervention(false);
    }
  };

  const lineColors = chart.series;
  const axisTick = { fontSize: 11, fill: chart.axis };
  const cohortTarget = course.attainmentPolicy.cohortTargetPercent;
  const assessedCloCount = analytics.cloSummaries.filter((c) => c.studentsWithValidEvidence > 0).length;
  const taughtNotAssessedCount = analytics.cloSummaries.filter((c) => c.statusCode === 'taught_not_assessed').length;
  const cloTargetMetCount = analytics.cloSummaries.filter(
    (c) =>
      c.statusCode === 'target_met_latest' ||
      c.statusCode === 'cumulative_target_met' ||
      c.statusCode === 'improvement_observed'
  ).length;
  const methodologyNumber = commentary ? 7 : 6;

  return (
    <div className="space-y-6">
      {/* Top Action Controls — hidden in Print/PDF */}
      <div className="no-print flex flex-col gap-4 rounded-card border border-line bg-surface p-4 shadow-raise lg:flex-row lg:items-center lg:justify-between">
        <Switch
          checked={anonymized}
          onChange={(next) => setAnonymized(next)}
          label={
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="size-4 text-attained" aria-hidden />
              {t('Anonymized / Aggregate-Only Report')}
            </span>
          }
          description={
            anonymized
              ? t('Safe for departmental/institutional sharing — zero student names or IDs.')
              : t('Internal professor copy — includes student-level attention appendix.')
          }
        />

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" disabled={generatingAi} onClick={() => void handleGenerateCommentary()}>
            <Sparkles className="size-4 text-accent-text" aria-hidden />
            {generatingAi ? t('Generating Grounded Commentary…') : t('AI Grounded Commentary')}
          </Button>
          <Button variant="outline" size="sm" disabled={exportingXlsx} onClick={() => void handleExportExcel()}>
            <FileSpreadsheet className="size-4 text-attained" aria-hidden />
            {exportingXlsx ? t('Exporting…') : t('Export Excel (.xlsx)')}
          </Button>
          <Button variant="primary" size="sm" onClick={() => window.print()}>
            <Printer className="size-4" aria-hidden />
            {t('Print / Save PDF')}
          </Button>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="no-print">
          <Callout tone="gap" icon={<AlertTriangle />}>
            {errorMsg}
          </Callout>
        </div>
      )}

      {/* Printable Report Surface */}
      <article
        aria-label={t('Course Learning Outcome Assessment Report')}
        className="space-y-10 rounded-card border border-line bg-surface p-5 shadow-raise sm:p-8 lg:p-10"
      >
        {/* Institutional Header */}
        <header className="print-break-inside-avoid space-y-5 border-b-2 border-ink pb-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <BrandLogo variant="horizontal" size="sm" />
            <Badge tone={anonymized ? 'attained' : 'gap'} className="uppercase tracking-wide">
              {anonymized ? <ShieldCheck aria-hidden /> : <Lock aria-hidden />}
              {anonymized ? t('Anonymized Aggregate Report') : t('Internal Professor Copy')}
            </Badge>
          </div>

          <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
            <div className="min-w-0 space-y-1.5">
              <p className="m-0 text-overline font-semibold tracking-[0.08em] text-faint uppercase">
                {course.institutionName}
              </p>
              <h2 className="m-0 text-2xl leading-tight font-semibold tracking-tight text-ink sm:text-[28px]">
                {t('Course Learning Outcome Assessment Report')}
              </h2>
              <p className="m-0 text-sm font-medium text-ink">
                {course.courseCode} — {course.courseTitle}
              </p>
              <p className="m-0 text-[13px] leading-5 text-muted">
                {course.academicTerm} · {course.section} · {course.faculty} · {course.department} · {course.programme}
              </p>
            </div>

            <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[13px] leading-5 md:min-w-64">
              <dt className="text-faint">{t('Instructor')}</dt>
              <dd className="m-0 font-medium text-ink">{course.ownerName}</dd>
              <dt className="text-faint">{t('Academic progress')}</dt>
              <dd className="m-0 font-medium text-ink tabular-nums">
                {t('Week {n} of {total}', { n: course.currentWeek, total: course.totalWeeks })}
              </dd>
              <dt className="text-faint">{t('Attainment policy')}</dt>
              <dd className="m-0 font-medium text-ink tabular-nums">v{course.attainmentPolicy.version}</dd>
              <dt className="text-faint">{t('Generated')}</dt>
              <dd className="m-0 font-medium text-ink tabular-nums">
                {new Date(analytics.computedAt).toLocaleDateString()}
              </dd>
            </dl>
          </div>
        </header>

        {/* Demo Data Transparency Notice */}
        {course.isDemonstrationCourse && (
          <Callout
            tone="partial"
            icon={<AlertTriangle />}
            title={t('Demonstration Course Disclosure')}
            className="print-break-inside-avoid"
          >
            {t(
              'Syllabus metadata, verbatim CLOs, PLOs, alignment matrix, and 15-week schedule originate from the official Université La Sagesse MGT 440 Fall 2026 syllabus. Student roster, examination items, rubric scores, and marks are synthetic demonstration data for workflow illustration only.'
            )}
          </Callout>
        )}

        {/* Section 1: Course & Teaching Coverage Summary */}
        <ReportSection id="report-s1" number="S1" title={t('Enrolment & Teaching Coverage Overview')}>
          <dl className="m-0 grid gap-px overflow-hidden rounded-control border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
            <ReportMetric
              label={t('Active Enrolment')}
              value={analytics.activeEnrolledCount}
              hint={t('{w} withdrawn · {n} total registered', {
                w: analytics.withdrawnCount,
                n: analytics.totalEnrolledAll,
              })}
            />
            <ReportMetric
              label={t('Teaching Coverage (Week {n})', { n: course.currentWeek })}
              value={`${analytics.completedChaptersByCurrentWeek}/${analytics.scheduledChaptersByCurrentWeek}`}
              hint={t('{done}/{total} total syllabus chapters completed', {
                done: analytics.completedChaptersTotal,
                total: analytics.totalChapters,
              })}
            />
            <ReportMetric
              label={t('CLOs Assessed')}
              value={`${assessedCloCount}/${analytics.cloSummaries.length}`}
              hint={t('{n} taught without assessment evidence', { n: taughtNotAssessedCount })}
            />
            <ReportMetric
              label={t('CLOs Meeting Cohort Target')}
              value={cloTargetMetCount}
              valueClassName="text-attained"
              hint={t('Target: {target}% of assessed students ≥ {threshold}%', {
                target: course.attainmentPolicy.cohortTargetPercent ?? '—',
                threshold: course.attainmentPolicy.individualThresholdPercent ?? '—',
              })}
            />
          </dl>
        </ReportSection>

        {/* Section 2: CLO Attainment Chart & Table */}
        <ReportSection id="report-s2" number="S2" title={t('Course Learning Outcomes (CLO) Attainment')}>
          <ReportFigure
            label={t('Figure 1.')}
            caption={
              cohortTarget !== null
                ? t('Latest and cumulative cohort attainment by CLO. The dashed line marks the cohort target of {n}%.', {
                    n: cohortTarget,
                  })
                : t('Latest and cumulative cohort attainment by CLO.')
            }
            heightClass="h-72"
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cloBarData} margin={{ top: 12, right: 20, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} vertical={false} />
                <XAxis dataKey="code" tick={axisTick} stroke={chart.grid} />
                <YAxis domain={[0, 100]} unit="%" tick={axisTick} stroke={chart.grid} />
                <Tooltip
                  contentStyle={tooltipStyle(chart)}
                  cursor={{ fill: chart.grid, opacity: 0.4 }}
                  formatter={(val) => (val !== null && val !== undefined ? `${val}%` : t('No evidence'))}
                />
                <Legend wrapperStyle={{ fontSize: 12, color: chart.axis }} />
                {cohortTarget !== null && (
                  <ReferenceLine
                    y={cohortTarget}
                    stroke={chart.gap}
                    strokeDasharray="4 4"
                    label={{
                      value: t('Target {n}%', { n: cohortTarget }),
                      position: 'right',
                      fontSize: 11,
                      fill: chart.gap,
                    }}
                  />
                )}
                <Bar dataKey="latest" name={t('Latest Attainment (%)')} fill={chart.series[1]} radius={[4, 4, 0, 0]} />
                <Bar
                  dataKey="cumulative"
                  name={t('Cumulative Attainment (%)')}
                  fill={chart.series[0]}
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </ReportFigure>

          <figure className="m-0 space-y-2">
            <DataFrame label={t('CLO attainment table')}>
              <table className="w-full min-w-[640px] border-separate border-spacing-0 text-left text-[13px]">
                <thead>
                  <tr>
                    <th scope="col" className={TH}>{t('CLO')}</th>
                    <th scope="col" className={TH}>{t('Short Description')}</th>
                    <th scope="col" className={cn(TH, 'text-center')}>{t('Assessed / Active')}</th>
                    <th scope="col" className={cn(TH, 'text-right')}>{t('Latest Attainment')}</th>
                    <th scope="col" className={cn(TH, 'text-right')}>{t('Cumulative')}</th>
                    <th scope="col" className={TH}>{t('Status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.cloSummaries.map((c) => (
                    <tr key={c.cloId}>
                      <th scope="row" className={cn(TD, 'font-semibold whitespace-nowrap text-accent-text')}>
                        {c.cloCode}
                      </th>
                      <td className={cn(TD, 'text-muted')}>{c.shortDescription}</td>
                      <td className={cn(TD, 'text-center whitespace-nowrap text-ink tabular-nums')}>
                        {c.studentsWithValidEvidence} / {c.totalEnrolledActive}
                        {c.studentsAbsentCount > 0 ? ` (${c.studentsAbsentCount} abs)` : ''}
                      </td>
                      <td className={cn(TD, 'text-right font-semibold text-ink tabular-nums')}>
                        {c.latestCohortAttainmentPercent !== null
                          ? `${roundDisplay(c.latestCohortAttainmentPercent)}%`
                          : '—'}
                      </td>
                      <td className={cn(TD, 'text-right text-ink tabular-nums')}>
                        {c.cumulativeCohortAttainmentPercent !== null
                          ? `${roundDisplay(c.cumulativeCohortAttainmentPercent)}%`
                          : '—'}
                      </td>
                      <td className={TD}>
                        <Badge size="sm" tone={cloStatusTone(c.statusCode)}>
                          {c.statusLabel}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataFrame>
            <figcaption className="text-xs leading-5 text-muted">
              <span className="font-semibold text-ink">{t('Table 1.')}</span>{' '}
              {t('CLO attainment summary with evidence denominators (active students only).')}
            </figcaption>
          </figure>
        </ReportSection>

        {/* Section 3 + 4: Assessments & Score Distribution + Reassessment Progression */}
        <div className="print-page-break grid gap-10 lg:grid-cols-2 lg:gap-8">
          <ReportSection
            id="report-s3"
            number="S3"
            title={t('Assessment Score Distribution')}
            actions={
              <SelectField
                aria-label={t('Assessment shown in distribution')}
                value={selectedDistSummary?.assessmentId ?? ''}
                onChange={(e) => setSelectedDistAssessmentId(e.target.value)}
                className="h-8 max-w-full text-[13px]"
              >
                {analytics.assessmentSummaries.map((a) => (
                  <option key={a.assessmentId} value={a.assessmentId}>
                    {a.name}
                  </option>
                ))}
              </SelectField>
            }
          >
            {selectedDistSummary && (
              <ReportFigure
                label={t('Figure 2.')}
                caption={t('Distribution of student scores — {name}.', { name: selectedDistSummary.name })}
                heightClass="h-56"
                footer={
                  <dl className="m-0 grid grid-cols-2 gap-px overflow-hidden rounded-control border border-line bg-line text-xs sm:grid-cols-4">
                    <MiniStat label={t('Assessed')} value={selectedDistSummary.assessedStudents} />
                    <MiniStat label={t('Absent')} value={selectedDistSummary.absentStudents} />
                    <MiniStat
                      label={t('Mean')}
                      value={
                        selectedDistSummary.averagePercent !== null
                          ? `${roundDisplay(selectedDistSummary.averagePercent)}%`
                          : '—'
                      }
                    />
                    <MiniStat
                      label={t('Median')}
                      value={
                        selectedDistSummary.medianPercent !== null
                          ? `${roundDisplay(selectedDistSummary.medianPercent)}%`
                          : '—'
                      }
                    />
                  </dl>
                }
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={selectedDistSummary.distributionBuckets}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} vertical={false} />
                    <XAxis dataKey="label" tick={axisTick} stroke={chart.grid} />
                    <YAxis allowDecimals={false} tick={axisTick} stroke={chart.grid} />
                    <Tooltip contentStyle={tooltipStyle(chart)} cursor={{ fill: chart.grid, opacity: 0.4 }} />
                    <Bar dataKey="count" name={t('Students')} fill={chart.accent} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ReportFigure>
            )}
          </ReportSection>

          <ReportSection id="report-s4" number="S4" title={t('Reassessment Progression Over Time')}>
            {trendCloCodes.length === 0 ? (
              <div className="flex h-56 items-center justify-center rounded-control border border-dashed border-line-strong p-4 text-center text-[13px] leading-6 text-muted">
                {t(
                  'Reassess a CLO across two or more graded assessments to visualize cohort progression over the semester.'
                )}
              </div>
            ) : (
              <ReportFigure
                label={t('Figure 3.')}
                caption={t('Mean cohort score per reassessed CLO across graded assessments, in academic-week order.')}
                heightClass="h-56"
              >
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendData} margin={{ top: 10, right: 16, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} vertical={false} />
                    <XAxis dataKey="name" tick={axisTick} stroke={chart.grid} />
                    <YAxis domain={[0, 100]} unit="%" tick={axisTick} stroke={chart.grid} />
                    <Tooltip
                      contentStyle={tooltipStyle(chart)}
                      formatter={(val) => (val !== null && val !== undefined ? `${val}%` : '—')}
                    />
                    <Legend wrapperStyle={{ fontSize: 11, color: chart.axis }} />
                    {trendCloCodes.map((code, idx) => (
                      <Line
                        key={code}
                        type="monotone"
                        dataKey={code}
                        name={t('{code} Avg %', { code })}
                        stroke={lineColors[idx % lineColors.length]}
                        strokeWidth={2.5}
                        dot={{ r: 4 }}
                        connectNulls
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </ReportFigure>
            )}
          </ReportSection>
        </div>

        {/* Section 5: Recorded Pedagogical Interventions */}
        <ReportSection
          id="report-s5"
          number="S5"
          title={t('Recorded Professor Interventions & Continuous Improvement Log')}
          actions={
            <Button
              variant={showAddIntervention ? 'secondary' : 'outline'}
              size="sm"
              aria-expanded={showAddIntervention}
              onClick={() => setShowAddIntervention((v) => !v)}
            >
              <Plus className="size-4" aria-hidden />
              {t('Log Intervention')}
            </Button>
          }
        >
          {showAddIntervention && (
            <form
              onSubmit={(e) => void handleAddIntervention(e)}
              className="no-print space-y-4 rounded-control border border-line bg-subtle p-4"
            >
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="block space-y-1.5">
                  <span className="block text-xs font-medium text-muted">{t('Academic Week')}</span>
                  <Input
                    type="number"
                    min={1}
                    max={course.totalWeeks}
                    value={intWeek}
                    onChange={(e) => setIntWeek(Number(e.target.value))}
                  />
                </label>
                <fieldset className="m-0 space-y-1.5 border-0 p-0 sm:col-span-2">
                  <legend className="mb-1.5 block p-0 text-xs font-medium text-muted">{t('Target CLOs')}</legend>
                  <div className="flex flex-wrap gap-1.5">
                    {course.clos.map((c) => {
                      const active = intCloIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            setIntCloIds((prev) =>
                              active ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                            )
                          }
                          className={cn(
                            'h-7 rounded-full px-2.5 text-xs font-medium tabular-nums transition-colors duration-120',
                            active
                              ? 'bg-accent text-accent-fg'
                              : 'border border-line bg-surface text-muted hover:bg-hover hover:text-ink'
                          )}
                        >
                          {c.code}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              </div>
              <label className="block space-y-1.5">
                <span className="block text-xs font-medium text-muted">
                  {t('Intervention Description (action taken after observing gaps)')}
                </span>
                <Textarea
                  rows={2}
                  required
                  value={intDesc}
                  onChange={(e) => setIntDesc(e.target.value)}
                  placeholder={t(
                    "e.g., Conducted dedicated workshop on Porter's Five Forces & feasibility analysis prior to Test 2."
                  )}
                />
              </label>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setShowAddIntervention(false)}>
                  {t('Cancel')}
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={savingIntervention}>
                  {savingIntervention ? t('Saving…') : t('Save Intervention')}
                </Button>
              </div>
            </form>
          )}

          {course.interventions.length === 0 ? (
            <p className="m-0 text-[13px] text-muted">{t('No pedagogical interventions recorded yet.')}</p>
          ) : (
            <ol className="m-0 list-none divide-y divide-line border-y border-line p-0">
              {course.interventions.map((inv) => (
                <li key={inv.id} className="print-break-inside-avoid grid gap-1 py-3 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-4">
                  <div className="text-xs text-muted tabular-nums">
                    <div className="font-semibold text-ink">{t('Week {n}', { n: inv.academicWeek })}</div>
                    <div>{inv.date}</div>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-faint">{t('Targets:')}</span>
                      {inv.cloIds.map((id) => (
                        <Badge key={id} size="sm" tone="accent">
                          {id}
                        </Badge>
                      ))}
                    </div>
                    <p className="m-0 text-[13px] leading-6 text-ink">{inv.description}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </ReportSection>

        {/* Section 6: Grounded AI Commentary (when generated) */}
        {commentary && (
          <ReportSection
            id="report-s6"
            number="S6"
            title={t('Grounded Analytical Commentary (AI Draft — Professor Review Required)')}
            className="print-page-break"
          >
            <div className="space-y-5 rounded-control border border-accent/20 bg-accent-soft/40 p-5">
              <Badge tone="accent">
                <Sparkles aria-hidden />
                {t('Generated from anonymized aggregate statistics only')}
              </Badge>
              <p className="m-0 text-sm leading-7 text-ink">{commentary.executiveSummary}</p>
              <div className="grid gap-5 md:grid-cols-2">
                <CommentaryList title={t('Key Strengths')} tone="text-attained" items={commentary.keyStrengths} />
                <CommentaryList title={t('Identified Learning Gaps')} tone="text-gap" items={commentary.learningGaps} />
                <CommentaryList
                  title={t('Reassessment & Teaching Alignment Notes')}
                  tone="text-accent-text"
                  items={[...commentary.reassessmentObservations, ...commentary.teachingAlignmentNotes]}
                />
                <CommentaryList
                  title={t('Recommended Next Actions')}
                  tone="text-formative"
                  items={commentary.recommendedNextActions}
                />
              </div>
              <p className="m-0 border-t border-line pt-3 text-[11px] leading-5 text-faint italic">
                {commentary.groundedNotice}
              </p>
            </div>
          </ReportSection>
        )}

        {/* Section 7: Methodology & Limitations Disclosure */}
        <section
          aria-labelledby="report-methodology"
          className="print-break-inside-avoid space-y-2 border-t border-line pt-5 text-[11.5px] leading-5 text-muted"
        >
          <h3 id="report-methodology" className="m-0 flex items-center gap-2 text-xs font-semibold tracking-wide text-ink uppercase">
            <Info className="size-3.5 text-faint" aria-hidden />
            <span className="text-accent-text tabular-nums">S{methodologyNumber}</span>
            {t('Methodology & Limitations Disclosure')}
          </h3>
          <ol className="m-0 list-decimal space-y-1 pl-5">
            <li>
              <strong className="font-semibold text-ink">{t('Deterministic Attainment Calculation:')}</strong>{' '}
              {t(
                'All percentages are computed directly from professor-entered exercise-level marks and approved Exercise × CLO allocations. Multi-CLO items enforce allocated max marks ≤ item max marks to prevent double counting.'
              )}
            </li>
            <li>
              <strong className="font-semibold text-ink">{t('Thresholds & Denominators:')}</strong>{' '}
              {t('Individual mastery threshold is')}{' '}
              {course.attainmentPolicy.individualThresholdPercent !== null
                ? `${course.attainmentPolicy.individualThresholdPercent}% (${course.attainmentPolicy.individualThresholdSource})`
                : t('unset (descriptive reporting only)')}
              {'; '}
              {t('cohort target is')}{' '}
              {course.attainmentPolicy.cohortTargetPercent !== null
                ? `${course.attainmentPolicy.cohortTargetPercent}%`
                : t('unset')}
              {'. '}
              {t('Withdrawn students ({n}) are excluded from active mastery denominators.', {
                n: analytics.withdrawnCount,
              })}
            </li>
            <li>
              <strong className="font-semibold text-ink">{t('Formative Separation:')}</strong>{' '}
              {t(
                'Live diagnostic classroom quizzes are strictly formative and excluded from summative CLO calculations unless explicitly changed in Attainment Policy.'
              )}
            </li>
            <li>
              <strong className="font-semibold text-ink">{t('Programme / Student Outcomes:')}</strong>{' '}
              {course.attainmentPolicy.programmeAggregationConfigured
                ? t('Course contributions follow the configured institutional aggregation rule.')
                : t(
                    'Course contributions to Programme / Student Outcomes are presented transparently by linked CLO without fabricating an official cross-course accreditation compliance score.'
                  )}
            </li>
          </ol>
        </section>

        {/* Internal Appendix — ONLY rendered when Anonymized is OFF */}
        {!anonymized && (
          <section
            aria-labelledby="report-appendix"
            className="print-page-break print-break-inside-avoid space-y-3 rounded-control border border-gap/25 bg-gap-soft/40 p-4 sm:p-5"
          >
            <div className="space-y-1">
              <h3 id="report-appendix" className="m-0 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[15px] font-semibold text-ink">
                <span className="text-xs font-semibold text-gap">{t('Appendix A')}</span>
                {t('Internal Professor Appendix — Active Students Requiring Follow-Up ({n})', {
                  n: studentsWithGaps.length,
                })}
              </h3>
              <p className="m-0 flex items-center gap-1.5 text-xs text-muted">
                <Lock className="size-3.5 text-gap" aria-hidden />
                {t('Confidential academic advising reference. Enable Anonymized Mode before sharing externally.')}
              </p>
            </div>
            <DataFrame label={t('Students requiring follow-up')}>
              <table className="w-full min-w-[560px] border-separate border-spacing-0 text-left text-[13px]">
                <thead>
                  <tr>
                    <th scope="col" className={TH}>{t('Student ID')}</th>
                    <th scope="col" className={TH}>{t('Name')}</th>
                    <th scope="col" className={TH}>{t('CLOs Below Threshold (Latest)')}</th>
                    <th scope="col" className={cn(TH, 'text-right')}>{t('Missing CLO Evidence')}</th>
                  </tr>
                </thead>
                <tbody>
                  {studentsWithGaps.map((s) => (
                    <tr key={s.studentUserId}>
                      <td className={cn(TD, 'font-mono text-xs text-muted tabular-nums')}>{s.studentId}</td>
                      <td className={cn(TD, 'font-medium text-ink')}>{s.fullName}</td>
                      <td className={cn(TD, 'text-gap tabular-nums')}>
                        {s.gapClos.length > 0 ? s.gapClos.join(', ') : t('None recorded')}
                      </td>
                      <td className={cn(TD, 'text-right whitespace-nowrap text-ink tabular-nums')}>
                        {t('{n} / {total} CLOs', { n: s.missingCount, total: course.clos.length })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataFrame>
          </section>
        )}
      </article>
    </div>
  );
};

/* ───────────────────────── Presentational helpers (report document) ───────────────────────── */

const TH = 'border-b border-line bg-subtle px-3 py-2 text-xs font-semibold text-muted';
const TD = 'border-b border-line px-3 py-2.5 align-top';

function ReportSection({
  id,
  number,
  title,
  actions,
  children,
  className,
}: {
  id: string;
  number: string;
  title: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section aria-labelledby={id} className={cn('print-break-inside-avoid min-w-0 space-y-4', className)}>
      <div className="flex flex-col gap-2 border-b border-line pb-2.5 sm:flex-row sm:items-end sm:justify-between">
        <h3 id={id} className="m-0 flex min-w-0 items-baseline gap-3 text-[15px] leading-6 font-semibold text-ink">
          <span className="shrink-0 text-xs font-semibold text-accent-text tabular-nums">{number}</span>
          <span className="min-w-0">{title}</span>
        </h3>
        {actions && <div className="no-print flex min-w-0 shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

function ReportFigure({
  label,
  caption,
  heightClass,
  footer,
  children,
}: {
  label: React.ReactNode;
  caption: React.ReactNode;
  heightClass: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <figure className="print-break-inside-avoid m-0 space-y-2">
      <div className={cn('w-full min-w-0 rounded-control border border-line bg-surface p-3', heightClass)}>{children}</div>
      {footer}
      <figcaption className="text-xs leading-5 text-muted">
        <span className="font-semibold text-ink">{label}</span> {caption}
      </figcaption>
    </figure>
  );
}

function ReportMetric({
  label,
  value,
  hint,
  valueClassName,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  hint: React.ReactNode;
  valueClassName?: string;
}) {
  return (
    <div className="space-y-1 bg-surface p-4">
      <dt className="text-xs font-medium text-muted">{label}</dt>
      <dd className={cn('m-0 text-[26px] leading-none font-semibold tracking-tight text-ink tabular-nums', valueClassName)}>
        {value}
      </dd>
      <dd className="m-0 text-[11.5px] leading-5 text-faint">{hint}</dd>
    </div>
  );
}

function MiniStat({ label, value }: { label: React.ReactNode; value: React.ReactNode }) {
  return (
    <div className="bg-surface px-3 py-2">
      <dt className="text-faint">{label}</dt>
      <dd className="m-0 font-semibold text-ink tabular-nums">{value}</dd>
    </div>
  );
}

function CommentaryList({ title, tone, items }: { title: React.ReactNode; tone: string; items: string[] }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <h4 className={cn('m-0 text-xs font-semibold tracking-wide uppercase', tone)}>{title}</h4>
      <ul className="m-0 list-disc space-y-1 pl-4 text-[13px] leading-6 text-ink">
        {items.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ul>
    </div>
  );
}
