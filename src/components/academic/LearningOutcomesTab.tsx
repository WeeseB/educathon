import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  GitCompareArrows,
  Grid3x3,
  Info,
  Layers,
  Save,
  Search,
  Sliders,
  Target,
  TrendingUp,
} from 'lucide-react';
import { attainmentTone, cloStatusTone, deltaClass, heatClass } from '../../design/academic';
import { Callout, DataFrame, EmptyState, Overline, SectionCard, SelectField, Switch, cn } from '../../design/components';
import { HeatLegend, MetricTile } from '../../design/heat';
import { Badge } from '../../design/ui/Badge';
import { Button } from '../../design/ui/Button';
import { Input } from '../../design/ui/Input';
import { Tabs } from '../../design/ui/Tabs';
import { useT } from '../../i18n/t';
import { AssessmentComparison } from './AssessmentComparison';
import { roundDisplay } from '../../lib/outcomeEngine';
import type {
  AbsentHandlingPolicy,
  AggregationMethod,
  AttainmentPolicy,
  CloStatusCode,
  CourseAnalyticsSnapshot,
  CourseRecord,
  ReassessmentPolicy,
} from '../../types/academic';

interface LearningOutcomesTabProps {
  course: CourseRecord;
  analytics: CourseAnalyticsSnapshot;
  onUpdateCourse: (
    patch: Partial<CourseRecord>,
    auditCategory: 'syllabus' | 'policy',
    auditSummary: string
  ) => Promise<void>;
}

type OutcomesSubTab = 'clo_dashboard' | 'student_matrix' | 'comparison' | 'programme_outcomes';
type MatrixMetricMode = 'latest' | 'cumulative' | 'delta';

function getStatusBadgeStyle(code: CloStatusCode): string {
  switch (code) {
    case 'improvement_observed':
      return 'bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950/40 dark:text-teal-200 dark:border-teal-800';
    case 'target_met_latest':
    case 'cumulative_target_met':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-800';
    case 'below_target':
      return 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-200 dark:border-rose-800';
    case 'taught_not_assessed':
    case 'evidence_incomplete':
      return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800';
    case 'teaching_not_recorded':
    case 'upcoming':
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
}

export const LearningOutcomesTab: React.FC<LearningOutcomesTabProps> = ({
  course,
  analytics,
  onUpdateCourse,
}) => {
  const t = useT();
  const [subTab, setSubTab] = useState<OutcomesSubTab>('clo_dashboard');
  const [expandedCloIds, setExpandedCloIds] = useState<Record<string, boolean>>({});
  const [showPolicyEditor, setShowPolicyEditor] = useState(false);

  // Policy draft state
  const [policyDraft, setPolicyDraft] = useState<AttainmentPolicy>(course.attainmentPolicy);
  const [savingPolicy, setSavingPolicy] = useState(false);

  // Matrix state
  const [matrixMode, setMatrixMode] = useState<MatrixMetricMode>('latest');
  const [matrixSearch, setMatrixSearch] = useState('');
  const [onlyGaps, setOnlyGaps] = useState(false);
  const [filterCloId, setFilterCloId] = useState<string>('ALL');
  const [maskStudentNames, setMaskStudentNames] = useState(false);
  const [selectedStudentUid, setSelectedStudentUid] = useState<string | null>(null);

  const toggleCloExpand = (cloId: string) => {
    setExpandedCloIds((prev) => ({ ...prev, [cloId]: !prev[cloId] }));
  };

  const handleSavePolicy = async () => {
    setSavingPolicy(true);
    try {
      const nextPolicy: AttainmentPolicy = {
        ...policyDraft,
        version: (course.attainmentPolicy.version || 1) + 1,
        updatedAt: new Date().toISOString(),
      };
      await onUpdateCourse(
        { attainmentPolicy: nextPolicy },
        'policy',
        `Updated attainment policy v${nextPolicy.version} (individual threshold: ${
          nextPolicy.individualThresholdPercent !== null ? `${nextPolicy.individualThresholdPercent}%` : 'descriptive only'
        }, cohort target: ${
          nextPolicy.cohortTargetPercent !== null ? `${nextPolicy.cohortTargetPercent}%` : 'unset'
        }, aggregation: ${nextPolicy.aggregationMethod}).`
      );
      setShowPolicyEditor(false);
    } finally {
      setSavingPolicy(false);
    }
  };

  const activeStudentsList = useMemo(() => {
    const list = Object.values(analytics.studentSummaries).filter(
      (s) => s.enrolmentStatus === 'active'
    );
    return list
      .filter((s) => {
        if (matrixSearch.trim()) {
          const q = matrixSearch.toLowerCase();
          const match =
            s.fullName.toLowerCase().includes(q) || s.studentId.toLowerCase().includes(q);
          if (!match) return false;
        }
        if (filterCloId !== 'ALL') {
          const sum = s.cloMap[filterCloId];
          if (!sum) return false;
          if (onlyGaps) {
            return sum.meetsThresholdOnLatest === false || sum.hasInsufficientEvidence;
          }
        } else if (onlyGaps) {
          const hasAnyGap = Object.values(s.cloMap).some(
            (c) => c.meetsThresholdOnLatest === false
          );
          if (!hasAnyGap) return false;
        }
        return true;
      })
      .sort((a, b) => a.studentId.localeCompare(b.studentId));
  }, [analytics.studentSummaries, matrixSearch, onlyGaps, filterCloId]);

  const poGroupsWithItems = useMemo(() => {
    return course.outcomeGroups.map((group) => ({
      group,
      items: analytics.programmeOutcomeContributions.filter((p) => p.groupId === group.id),
    }));
  }, [course.outcomeGroups, analytics.programmeOutcomeContributions]);

  const selectedStudentDetail = selectedStudentUid
    ? analytics.studentSummaries[selectedStudentUid] ?? null
    : null;

  const cohortThreshold = course.attainmentPolicy.individualThresholdPercent ?? 70;

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <Tabs
          label={t('Learning Outcomes')}
          value={subTab}
          onChange={setSubTab}
          items={[
            { value: 'clo_dashboard', label: t('Course Outcome Dashboard'), icon: <Target />, count: analytics.cloSummaries.length },
            { value: 'student_matrix', label: t('Student × CLO Heatmap'), icon: <Grid3x3 />, count: analytics.activeEnrolledCount },
            { value: 'comparison', label: t('Assessment Comparison'), icon: <GitCompareArrows /> },
            { value: 'programme_outcomes', label: t('SO / PLO Contribution'), icon: <Layers />, count: analytics.programmeOutcomeContributions.length },
          ]}
          className="flex-1"
        />
        <Button
          variant="outline"
          size="sm"
          className="no-print"
          onClick={() => {
            setPolicyDraft(course.attainmentPolicy);
            setShowPolicyEditor((v) => !v);
          }}
        >
          <Sliders aria-hidden />
          {t('Attainment Policy (v{n})', { n: course.attainmentPolicy.version })}
        </Button>
      </div>

      {/* Active policy summary */}
      <dl className="grid gap-px overflow-hidden rounded-card border border-line bg-line sm:grid-cols-2 xl:grid-cols-5">
        {[
          [
            t('Individual threshold'),
            course.attainmentPolicy.individualThresholdPercent !== null
              ? `${course.attainmentPolicy.individualThresholdPercent}% · ${course.attainmentPolicy.individualThresholdSource}`
              : t('Not configured (descriptive scores only)'),
          ],
          [
            t('Cohort target'),
            course.attainmentPolicy.cohortTargetPercent !== null
              ? t('{n}% of assessed students', { n: course.attainmentPolicy.cohortTargetPercent })
              : t('Not configured'),
          ],
          [
            t('Aggregation'),
            course.attainmentPolicy.aggregationMethod === 'points_weighted'
              ? t('Points-weighted (earned / max)')
              : t('Assessment-weighted'),
          ],
          [
            t('Absent handling'),
            course.attainmentPolicy.absentHandling === 'count_as_zero'
              ? t('Counted as 0')
              : t('Excluded from mastery denominator'),
          ],
          [
            t('Formative live quizzes'),
            course.attainmentPolicy.includeFormativeQuizzesInSummative
              ? t('Included in summative')
              : t('Strictly separated from summative'),
          ],
        ].map(([label, value]) => (
          <div key={label} className="bg-surface px-4 py-3">
            <dt className="text-overline font-semibold tracking-[0.06em] text-faint uppercase">{label}</dt>
            <dd className="m-0 mt-1 text-[13px] leading-5 font-medium text-ink">{value}</dd>
          </div>
        ))}
      </dl>


      {/* Configurable Attainment Policy Editor */}
      {showPolicyEditor && (
        <div className="rounded-xl border border-indigo-200 bg-white p-5 shadow-sm dark:border-indigo-900/50 dark:bg-slate-900">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Configure Course Attainment Policy
              </h3>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                All CLO percentages and status flags are deterministically recalculated from exercise-level
                marks using these rules. Leave thresholds blank to view descriptive scores without official
                pass/fail claims.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Individual Mastery Threshold (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                placeholder="Blank = descriptive only"
                value={policyDraft.individualThresholdPercent ?? ''}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    individualThresholdPercent: e.target.value === '' ? null : Number(e.target.value),
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Cohort Target (% of assessed students)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                placeholder="e.g. 75"
                value={policyDraft.cohortTargetPercent ?? ''}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    cohortTargetPercent: e.target.value === '' ? null : Number(e.target.value),
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Threshold Source Note
              </label>
              <input
                type="text"
                value={policyDraft.individualThresholdSource}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({ ...prev, individualThresholdSource: e.target.value }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Aggregation Method
              </label>
              <select
                value={policyDraft.aggregationMethod}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    aggregationMethod: e.target.value as AggregationMethod,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="points_weighted">Points-weighted (sum earned / sum max)</option>
                <option value="assessment_weighted">Assessment-weighted (equal / configured weights)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Absent Student Handling
              </label>
              <select
                value={policyDraft.absentHandling}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    absentHandling: e.target.value as AbsentHandlingPolicy,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="exclude_from_attainment_report_participation">
                  Exclude from mastery denominator & report participation separately
                </option>
                <option value="count_as_zero">Count absent as zero (0)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Reassessment Tracking
              </label>
              <select
                value={policyDraft.reassessmentPolicy}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    reassessmentPolicy: e.target.value as ReassessmentPolicy,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="track_both_latest_and_cumulative">
                  Track both latest reassessment & cumulative evidence
                </option>
                <option value="latest_supersedes_concern">
                  Latest reassessment supersedes prior gap status
                </option>
              </select>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3 dark:border-slate-800">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={policyDraft.programmeAggregationConfigured}
                onChange={(e) =>
                  setPolicyDraft((prev) => ({
                    ...prev,
                    programmeAggregationConfigured: e.target.checked,
                  }))
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              Institutional SO/PLO cross-course aggregation formula has been explicitly configured
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPolicyEditor(false)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingPolicy}
                onClick={() => void handleSavePolicy()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-950 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-900 disabled:opacity-50 dark:bg-indigo-600"
              >
                <Save className="h-3.5 w-3.5" />
                {savingPolicy ? 'Recalculating…' : 'Save Policy & Recalculate'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 1: CLO ATTAINMENT DASHBOARD */}
      {subTab === 'clo_dashboard' && (
        <div className="space-y-3">
          {analytics.cloSummaries.map((clo) => {
            const expanded = Boolean(expandedCloIds[clo.cloId]);
            const linkedPos = course.programmeOutcomes.filter((po) =>
              clo.linkedProgrammeOutcomeIds.includes(po.id)
            );
            const tone = cloStatusTone(clo.statusCode);
            return (
              <article key={clo.cloId} className="overflow-hidden rounded-card border border-line bg-surface shadow-raise">
                <div className="grid gap-5 p-5 lg:grid-cols-[1fr_auto]">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-[7px] bg-brand-ink px-2 py-0.5 text-xs font-bold tracking-wide text-white">{clo.cloCode}</span>
                      <Badge tone={tone}>
                        {clo.statusCode === 'improvement_observed' && <TrendingUp aria-hidden />}
                        {(clo.statusCode === 'target_met_latest' || clo.statusCode === 'cumulative_target_met') && <CheckCircle2 aria-hidden />}
                        {(clo.statusCode === 'below_target' || clo.statusCode === 'taught_not_assessed') && <AlertTriangle aria-hidden />}
                        {clo.statusLabel}
                      </Badge>
                      {clo.reassessed && (
                        <Badge tone="formative">{t('Reassessed ({n} assessments)', { n: clo.assessmentTrend.length })}</Badge>
                      )}
                    </div>
                    <h3 className="mt-2.5 mb-0 text-[15px] leading-6 font-semibold text-ink">{clo.shortDescription}</h3>
                    <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-[13px] sm:grid-cols-3">
                      <div>
                        <dt className="text-xs text-faint">{t('Teaching coverage')}</dt>
                        <dd className="m-0 font-medium text-ink tabular-nums">
                          {t('{done}/{total} chapters', { done: clo.teachingCompletedChaptersCount, total: clo.teachingTotalChaptersCount })}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-faint">{t('Approved assessment items')}</dt>
                        <dd className="m-0 font-medium text-ink tabular-nums">{clo.assessmentCoverageCount}</dd>
                      </div>
                      <div className="col-span-2 sm:col-span-1">
                        <dt className="text-xs text-faint">{t('Denominator')}</dt>
                        <dd className="m-0 font-medium text-ink">
                          {t('{n} assessed of {total} active', { n: clo.studentsWithValidEvidence, total: clo.totalEnrolledActive })}
                          <span className="font-normal text-faint">
                            {clo.studentsWithoutEvidence > 0 ? ` · ${t('{n} without evidence', { n: clo.studentsWithoutEvidence })}` : ''}
                            {clo.studentsAbsentCount > 0 ? ` · ${t('{n} absent', { n: clo.studentsAbsentCount })}` : ''}
                            {clo.withdrawnCount > 0 ? ` · ${t('{n} withdrawn', { n: clo.withdrawnCount })}` : ''}
                          </span>
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="flex items-stretch gap-3">
                    <MetricTile
                      label={t('Latest Attainment')}
                      value={clo.latestCohortAttainmentPercent !== null ? `${roundDisplay(clo.latestCohortAttainmentPercent)}%` : '—'}
                      hint={
                        clo.studentsWithValidEvidence > 0 && clo.individualThresholdPercent !== null
                          ? `${clo.studentsMeetingLatestThreshold}/${clo.studentsWithValidEvidence} ≥ ${clo.individualThresholdPercent}%`
                          : clo.averageLatestScorePercent !== null
                            ? t('Avg {n}%', { n: roundDisplay(clo.averageLatestScorePercent) })
                            : t('No evidence yet')
                      }
                      tone={tone}
                    />
                    <MetricTile
                      label={t('Cumulative')}
                      value={clo.cumulativeCohortAttainmentPercent !== null ? `${roundDisplay(clo.cumulativeCohortAttainmentPercent)}%` : '—'}
                      hint={clo.averageCumulativeScorePercent !== null ? t('Avg {n}%', { n: roundDisplay(clo.averageCumulativeScorePercent) }) : '—'}
                    />
                    <Button
                      variant="outline"
                      size="icon"
                      className="self-center"
                      onClick={() => toggleCloExpand(clo.cloId)}
                      aria-expanded={expanded}
                      aria-label={t('Toggle details for {code}', { code: clo.cloCode })}
                    >
                      {expanded ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
                    </Button>
                  </div>
                </div>

                {clo.assessmentTrend.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-line bg-subtle/50 px-5 py-3">
                    <span className="text-overline font-semibold tracking-[0.06em] text-faint uppercase">{t('Assessment Timeline')}</span>
                    {clo.assessmentTrend.map((pt, idx) => (
                      <React.Fragment key={pt.assessmentId}>
                        {idx > 0 && <ArrowRight className="size-3.5 text-faint" aria-hidden />}
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-ink">
                          <span className="font-medium">{pt.assessmentName}</span>
                          <span className="text-faint">{t('W{n}', { n: pt.academicWeek })}</span>
                          <strong className="text-accent-text tabular-nums">{t('Avg {n}%', { n: roundDisplay(pt.averagePercent) })}</strong>
                          {pt.attainmentPercent !== null && (
                            <span className="text-attained tabular-nums">· {t('{n}% met', { n: roundDisplay(pt.attainmentPercent) })}</span>
                          )}
                        </span>
                      </React.Fragment>
                    ))}
                  </div>
                )}

                {expanded && (
                  <div className="grid gap-6 border-t border-line bg-subtle/40 px-5 py-5 lg:grid-cols-2">
                    <div className="space-y-4">
                      <div>
                        <Overline>{t('Official Verbatim Syllabus Wording')}</Overline>
                        <blockquote className="m-0 mt-2 rounded-control border-l-[3px] border-accent bg-surface px-4 py-3 text-sm leading-6 text-ink">
                          {clo.officialWording}
                        </blockquote>
                      </div>
                      <div>
                        <Overline>{t('Aligned Programme / Student Outcomes')}</Overline>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {linkedPos.length === 0 ? (
                            <span className="text-sm text-muted">{t('No programme outcomes linked.')}</span>
                          ) : (
                            linkedPos.map((po) => {
                              const grp = course.outcomeGroups.find((g) => g.id === po.groupId);
                              return (
                                <Badge key={po.id} tone="descriptive">
                                  {grp ? `${grp.name}: ` : ''}
                                  {po.displayCode}
                                </Badge>
                              );
                            })
                          )}
                        </div>
                      </div>
                    </div>

                    <div>
                      <Overline>{t('Approved Assessment Evidence Items ({n})', { n: clo.evidenceItems.length })}</Overline>
                      {clo.evidenceItems.length === 0 ? (
                        <Callout tone="partial" icon={<AlertTriangle />} className="mt-2">
                          {t('No approved examination exercises or rubric criteria are currently mapped to {code}. Map exercises in the Assessments tab to prevent assessment gaps.', {
                            code: clo.cloCode,
                          })}
                        </Callout>
                      ) : (
                        <ul className="m-0 mt-2 list-none divide-y divide-line overflow-hidden rounded-control border border-line bg-surface p-0">
                          {clo.evidenceItems.map((ev) => (
                            <li key={`${ev.assessmentId}-${ev.itemId}`} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[13px]">
                              <span className="min-w-0 truncate">
                                <span className="font-medium text-ink">{ev.assessmentName}</span>
                                <span className="text-muted"> · {ev.itemLabel}</span>
                              </span>
                              <span className="flex shrink-0 items-center gap-2">
                                <span className="font-medium text-muted tabular-nums">{t('{n} pts', { n: ev.allocatedMaxMarks })}</span>
                                <Badge size="sm" tone={ev.measurementType === 'direct' ? 'attained' : 'partial'}>
                                  {ev.measurementType === 'direct' ? t('Direct') : t('Allocated Est.')}
                                </Badge>
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* SUB-TAB 2: STUDENT × CLO HEATMAP */}
      {subTab === 'student_matrix' && (
        <div className="space-y-4">
          <div className="no-print flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
                <Input
                  type="search"
                  value={matrixSearch}
                  onChange={(e) => setMatrixSearch(e.target.value)}
                  placeholder={t('Search student or ID…')}
                  aria-label={t('Search student or ID…')}
                  className="pl-9"
                />
              </div>
              <SelectField value={filterCloId} onChange={(e) => setFilterCloId(e.target.value)} aria-label={t('Focus CLO')}>
                <option value="ALL">{t('All CLOs')}</option>
                {course.clos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {t('Focus {code}', { code: c.code })}
                  </option>
                ))}
              </SelectField>
              <Switch checked={onlyGaps} onChange={setOnlyGaps} label={t('Show learning gaps only')} className="ml-1" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Tabs
                variant="segmented"
                size="sm"
                label={t('Matrix metric')}
                value={matrixMode}
                onChange={setMatrixMode}
                items={[
                  { value: 'latest', label: t('Latest') },
                  { value: 'cumulative', label: t('Cumulative') },
                  { value: 'delta', label: t('Change (pp)') },
                ]}
              />
              <Button variant={maskStudentNames ? 'secondary' : 'outline'} size="sm" onClick={() => setMaskStudentNames((v) => !v)} aria-pressed={maskStudentNames}>
                {maskStudentNames ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                {maskStudentNames ? t('Names Masked (Projector Safe)') : t('Mask Names for Projection')}
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="m-0 flex items-center gap-2 text-xs text-muted">
              <Info className="size-3.5 shrink-0 text-accent-text" aria-hidden />
              {t('Professor-only view. Mask names before projecting on a classroom screen.')}
            </p>
            <HeatLegend mode={matrixMode} threshold={cohortThreshold} />
          </div>

          {activeStudentsList.length === 0 ? (
            <EmptyState icon={<Search />} title={t('No students match these filters.')} />
          ) : (
            <DataFrame label={t('Student × CLO Heatmap')} className="max-h-[70vh]">
              <table className="w-full border-separate border-spacing-0 text-left text-[13px]">
                <thead>
                  <tr>
                    <th className="sticky top-0 left-0 z-20 min-w-[200px] border-b border-line bg-subtle px-4 py-3 text-xs font-semibold text-muted">
                      {t('Student')}
                    </th>
                    {course.clos.map((c) => (
                      <th
                        key={c.id}
                        scope="col"
                        title={c.officialWording}
                        className={cn(
                          'sticky top-0 z-10 min-w-[76px] border-b border-line bg-subtle px-1.5 py-3 text-center text-xs font-semibold',
                          filterCloId === c.id ? 'text-accent-text' : 'text-muted',
                        )}
                      >
                        {c.code}
                      </th>
                    ))}
                  </tr>
                  <tr>
                    <th className="sticky top-[41px] left-0 z-20 border-b border-line bg-surface px-4 py-2 text-xs font-medium text-faint">
                      {matrixMode === 'delta' ? t('Cohort change') : t('Cohort attainment')}
                    </th>
                    {course.clos.map((c) => {
                      const summary = analytics.cloSummaries.find((s) => s.cloId === c.id);
                      const v =
                        matrixMode === 'cumulative' ? summary?.cumulativeCohortAttainmentPercent : summary?.latestCohortAttainmentPercent;
                      return (
                        <th key={c.id} className="sticky top-[41px] z-10 border-b border-line bg-surface px-1.5 py-2 text-center text-xs font-semibold text-ink tabular-nums">
                          {matrixMode === 'delta' ? '—' : v !== null && v !== undefined ? `${roundDisplay(v)}%` : '—'}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {activeStudentsList.map((stu, idx) => {
                    const selected = selectedStudentUid === stu.studentUserId;
                    return (
                      <tr key={stu.studentUserId} className={cn('group', selected && 'bg-accent-soft')}>
                        <th
                          scope="row"
                          className={cn(
                            'sticky left-0 z-10 border-b border-line px-4 py-1.5 text-left font-normal',
                            selected ? 'bg-accent-soft' : 'bg-surface group-hover:bg-hover',
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedStudentUid(selected ? null : stu.studentUserId)}
                            aria-expanded={selected}
                            className="block w-full rounded-[6px] text-left"
                          >
                            <span className="block truncate font-medium text-ink">
                              {maskStudentNames ? t('Student #{n}', { n: idx + 1 }) : stu.fullName}
                            </span>
                            <span className="block font-mono text-[11px] text-faint">
                              {maskStudentNames ? t('ID Masked') : stu.studentId}
                            </span>
                          </button>
                        </th>

                        {course.clos.map((clo) => {
                          const cell = stu.cloMap[clo.id];
                          const base = 'border-b border-line p-1';
                          if (!cell || cell.hasInsufficientEvidence) {
                            return (
                              <td key={clo.id} className={base}>
                                <span
                                  className="flex h-10 items-center justify-center rounded-[7px] bg-[repeating-linear-gradient(135deg,var(--ui-subtle)_0_4px,transparent_4px_8px)] text-[11px] text-faint"
                                  title={t('No evidence')}
                                >
                                  {t('No evid.')}
                                </span>
                              </td>
                            );
                          }

                          if (matrixMode === 'delta') {
                            const d = cell.improvementDeltaPoints;
                            return (
                              <td key={clo.id} className={base}>
                                <span className={cn('flex h-10 items-center justify-center rounded-[7px] font-semibold tabular-nums', deltaClass(d))}>
                                  {d === null ? t('1 pt') : `${d > 0 ? '+' : ''}${roundDisplay(d)} pp`}
                                </span>
                              </td>
                            );
                          }

                          const score = matrixMode === 'latest' ? cell.latestPercent : cell.cumulativePercent;
                          const met = matrixMode === 'latest' ? cell.meetsThresholdOnLatest : cell.meetsThresholdOnCumulative;
                          const flags = [cell.hasAllocatedEstimate ? t('Est') : null, cell.hasGroupEvidence ? t('Grp') : null].filter(Boolean);
                          return (
                            <td key={clo.id} className={base}>
                              <span
                                title={`${clo.code} · ${met === true ? t('Met') : met === false ? t('Gap') : t('Descriptive')}${flags.length ? ` · ${flags.join(' · ')}` : ''}`}
                                className={cn(
                                  'relative flex h-10 flex-col items-center justify-center rounded-[7px] leading-tight tabular-nums',
                                  met === null ? 'bg-descriptive-soft text-descriptive' : heatClass(score, cohortThreshold),
                                  met === false && 'ring-1 ring-gap/30 ring-inset',
                                )}
                              >
                                <span className="font-semibold">{score !== null ? `${roundDisplay(score)}%` : '—'}</span>
                                <span className="text-[9px] font-semibold tracking-wide uppercase opacity-70">
                                  {met === true ? t('Met') : met === false ? t('Gap') : t('Desc.')}
                                  {flags.length ? ` · ${flags.join(' · ')}` : ''}
                                </span>
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </DataFrame>
          )}

          {selectedStudentDetail && (
            <SectionCard
              title={t('Evidence Drill-Down: {name}', {
                name: maskStudentNames ? t('Selected Student (Masked)') : `${selectedStudentDetail.fullName} (${selectedStudentDetail.studentId})`,
              })}
              description={t('Deterministic CLO evidence derived from approved exercise-level marks.')}
              actions={
                <Button variant="outline" size="sm" onClick={() => setSelectedStudentUid(null)}>
                  {t('Close')}
                </Button>
              }
            >
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {Object.values(selectedStudentDetail.cloMap).map((c) => (
                  <div key={c.cloId} className="rounded-control border border-line p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-accent-text">{c.cloCode}</span>
                      <Badge size="sm" tone={attainmentTone(c.meetsThresholdOnLatest === true ? 'met' : c.meetsThresholdOnLatest === false ? 'gap' : c.hasInsufficientEvidence ? '' : 'descriptive')}>
                        {c.statusLabel}
                      </Badge>
                    </div>
                    <div className="mt-2 flex items-baseline gap-3 text-[13px]">
                      <span>
                        <span className="text-faint">{t('Latest')} </span>
                        <strong className="text-ink tabular-nums">{c.latestPercent !== null ? `${roundDisplay(c.latestPercent)}%` : '—'}</strong>
                      </span>
                      <span>
                        <span className="text-faint">{t('Cumulative')} </span>
                        <strong className="text-ink tabular-nums">{c.cumulativePercent !== null ? `${roundDisplay(c.cumulativePercent)}%` : '—'}</strong>
                      </span>
                    </div>
                    {c.assessmentHistory.length > 0 && (
                      <ul className="m-0 mt-2 list-none space-y-0.5 p-0 text-xs text-muted">
                        {c.assessmentHistory.map((h) => (
                          <li key={h.assessmentId} className="flex justify-between gap-2">
                            <span className="truncate">{h.assessmentName}</span>
                            <span className="shrink-0 tabular-nums">
                              {h.earnedMarks}/{h.maxMarks} · {roundDisplay(h.percent)}%
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </SectionCard>
          )}
        </div>
      )}

      {/* SUB-TAB: ASSESSMENT COMPARISON */}
      {subTab === 'comparison' && <AssessmentComparison course={course} analytics={analytics} threshold={cohortThreshold} />}

      {/* SUB-TAB 3: SO / PLO COURSE CONTRIBUTION */}
      {subTab === 'programme_outcomes' && (
        <div className="space-y-5">
          {!course.attainmentPolicy.programmeAggregationConfigured && (
            <div className="flex items-start gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs text-indigo-950 dark:border-indigo-900/60 dark:bg-indigo-950/30 dark:text-indigo-100">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-700 dark:text-indigo-300" />
              <div>
                <div className="font-semibold">
                  Course-Level Contribution View — No Fabricated Institutional Attainment
                </div>
                <p className="mt-1 leading-relaxed text-indigo-900/90 dark:text-indigo-200">
                  This course contributes aligned CLO evidence to the Student / Programme Outcomes below.
                  Because no institutional cross-course aggregation formula is configured in Attainment Policy,
                  ConceptLens transparently reports linked CLO performance instead of inventing a single
                  unofficial programme attainment percentage.
                </p>
              </div>
            </div>
          )}

          {poGroupsWithItems.map(({ group, items }) => (
            <div
              key={group.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-4 border-b border-slate-100 pb-3 dark:border-slate-800">
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {group.categoryLabel} Group
                </span>
                <h3 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-white">
                  {group.name}
                </h3>
                {group.description && (
                  <p className="mt-0.5 text-xs text-slate-500">{group.description}</p>
                )}
              </div>

              <div className="space-y-3">
                {items.map((po) => (
                  <div
                    key={po.programmeOutcomeId}
                    className="rounded-lg border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/40"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <span className="rounded bg-indigo-950 px-2 py-0.5 text-xs font-bold text-white dark:bg-indigo-600">
                          {po.displayCode}
                        </span>
                        <span className="ml-2 text-xs font-medium text-slate-500">
                          Internal ID: {po.programmeOutcomeId}
                        </span>
                      </div>
                      <span className="text-xs font-medium text-teal-700 dark:text-teal-300">
                        {po.assessedLinkedCloCount}/{po.linkedCloIds.length} linked CLOs assessed
                      </span>
                    </div>

                    <p className="mt-2 text-sm text-slate-800 dark:text-slate-200">
                      {po.officialWording}
                    </p>

                    <div className="mt-3 flex flex-wrap gap-2">
                      {po.linkedCloSummaries.map((lc) => (
                        <div
                          key={lc.cloId}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                        >
                          <span className="font-bold text-indigo-950 dark:text-indigo-300">
                            {lc.cloCode}
                          </span>
                          <span className="mx-1.5 text-slate-300">|</span>
                          <span>
                            Latest:{' '}
                            <strong className="tabular-nums">
                              {lc.latestCohortAttainmentPercent !== null
                                ? `${roundDisplay(lc.latestCohortAttainmentPercent)}%`
                                : 'No evidence'}
                            </strong>
                          </span>
                          <span className="ml-2 text-[11px] text-slate-500">({lc.statusLabel})</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
