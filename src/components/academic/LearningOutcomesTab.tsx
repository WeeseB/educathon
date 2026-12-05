import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Filter,
  Info,
  Layers,
  Save,
  Search,
  Sliders,
  Target,
  TrendingUp,
} from 'lucide-react';
import { getInstitutionTerminology } from '../../lib/institutionProfile';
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

type OutcomesSubTab = 'clo_dashboard' | 'student_matrix' | 'programme_outcomes';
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
  const terms = getInstitutionTerminology(course.institutionType);

  const [subTab, setSubTab] = useState<OutcomesSubTab>('clo_dashboard');
  const [expandedCloIds, setExpandedCloIds] = useState<Record<string, boolean>>({});
  const [showPolicyEditor, setShowPolicyEditor] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  // Reset local course-specific state whenever switching courses
  useEffect(() => {
    setPolicyDraft(course.attainmentPolicy);
    setShowPolicyEditor(false);
    setExpandedCloIds({});
    setFilterCloId('ALL');
    setSelectedStudentUid(null);
    setMatrixSearch('');
    setOnlyGaps(false);
    setErrorMsg(null);
  }, [course.id]);

  // Keep policyDraft synced when policy updates externally while editor is closed
  useEffect(() => {
    if (!showPolicyEditor) {
      setPolicyDraft(course.attainmentPolicy);
    }
  }, [course.attainmentPolicy, showPolicyEditor]);

  const toggleCloExpand = (cloId: string) => {
    setExpandedCloIds((prev) => ({ ...prev, [cloId]: !prev[cloId] }));
  };

  const handleSavePolicy = async () => {
    setSavingPolicy(true);
    setErrorMsg(null);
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
          nextPolicy.individualThresholdPercent !== null
            ? `${nextPolicy.individualThresholdPercent}%`
            : 'descriptive only'
        }, cohort target: ${
          nextPolicy.cohortTargetPercent !== null ? `${nextPolicy.cohortTargetPercent}%` : 'unset'
        }, reassessment: ${nextPolicy.reassessmentPolicy}, formative included: ${
          nextPolicy.includeFormativeQuizzesInSummative ? 'yes' : 'no'
        }).`
      );
      setShowPolicyEditor(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update attainment policy.');
    } finally {
      setSavingPolicy(false);
    }
  };

  const isLatestSupersedes = course.attainmentPolicy.reassessmentPolicy === 'latest_supersedes_concern';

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

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200 flex items-center gap-2"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('clo_dashboard')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition cursor-pointer ${
              subTab === 'clo_dashboard'
                ? 'bg-indigo-950 text-white dark:bg-indigo-600'
                : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
            }`}
          >
            <Target className="h-4 w-4" />
            {terms.courseSingular} Outcome Dashboard ({analytics.cloSummaries.length} {terms.outcomeCodePrefix}s)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('student_matrix')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition cursor-pointer ${
              subTab === 'student_matrix'
                ? 'bg-indigo-950 text-white dark:bg-indigo-600'
                : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
            }`}
          >
            <Filter className="h-4 w-4" />
            Student × {terms.outcomeCodePrefix} Matrix ({analytics.activeEnrolledCount} active)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('programme_outcomes')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition cursor-pointer ${
              subTab === 'programme_outcomes'
                ? 'bg-indigo-950 text-white dark:bg-indigo-600'
                : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
            }`}
          >
            <Layers className="h-4 w-4" />
            {terms.programmeOutcomeShort} Contribution ({analytics.programmeOutcomeContributions.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setPolicyDraft(course.attainmentPolicy);
            setShowPolicyEditor((v) => !v);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
        >
          <Sliders className="h-3.5 w-3.5" />
          Configure Attainment Policy (v{course.attainmentPolicy.version})
        </button>
      </div>

      {/* Active Policy Summary Bar */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
          <span>
            <strong className="font-semibold text-slate-900 dark:text-white">Individual Threshold:</strong>{' '}
            {course.attainmentPolicy.individualThresholdPercent !== null
              ? `${course.attainmentPolicy.individualThresholdPercent}% (${course.attainmentPolicy.individualThresholdSource})`
              : 'Not configured (descriptive scores only)'}
          </span>
          <span>
            <strong className="font-semibold text-slate-900 dark:text-white">Cohort Target:</strong>{' '}
            {course.attainmentPolicy.cohortTargetPercent !== null
              ? `${course.attainmentPolicy.cohortTargetPercent}% of assessed students`
              : 'Not configured'}
          </span>
          <span>
            <strong className="font-semibold text-slate-900 dark:text-white">Aggregation:</strong>{' '}
            {course.attainmentPolicy.aggregationMethod === 'points_weighted'
              ? 'Points-weighted (earned / max)'
              : 'Assessment-weighted'}
          </span>
          <span>
            <strong className="font-semibold text-slate-900 dark:text-white">Reassessment Rule:</strong>{' '}
            {isLatestSupersedes
              ? 'Latest reassessment supersedes prior gap concern'
              : 'Track both latest & cumulative evidence'}
          </span>
          <span>
            <strong className="font-semibold text-slate-900 dark:text-white">Absent Handling:</strong>{' '}
            {course.attainmentPolicy.absentHandling === 'count_as_zero'
              ? 'Counted as 0'
              : 'Excluded from mastery denominator & reported separately'}
          </span>
          <span>
            <strong className="font-semibold text-slate-900 dark:text-white">Formative Live Quizzes:</strong>{' '}
            {course.attainmentPolicy.includeFormativeQuizzesInSummative
              ? 'Included in outcomes'
              : 'Strictly separated from summative'}
          </span>
        </div>
      </div>

      {/* Configurable Attainment Policy Editor */}
      {showPolicyEditor && (
        <div className="rounded-xl border border-indigo-200 bg-white p-5 shadow-sm dark:border-indigo-900/50 dark:bg-slate-900">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Configure Attainment Policy
              </h3>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                All {terms.outcomeCodePrefix} percentages and status flags are deterministically recalculated from
                exercise-level marks using these rules. Leave thresholds blank to view descriptive scores without
                official pass/fail claims.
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
                  Exclude from mastery denominator &amp; report participation separately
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
                  Track both latest reassessment &amp; cumulative evidence
                </option>
                <option value="latest_supersedes_concern">
                  Latest reassessment supersedes prior gap status
                </option>
              </select>
            </div>
          </div>

          <div className="mt-4 space-y-2.5 border-t border-slate-200 pt-3 dark:border-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(policyDraft.includeFormativeQuizzesInSummative)}
                  onChange={(e) =>
                    setPolicyDraft((prev) => ({
                      ...prev,
                      includeFormativeQuizzesInSummative: e.target.checked,
                    }))
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>
                  <strong>Include Formative Live Quizzes in Outcomes</strong> (off by default so in-class checks stay strictly formative)
                </span>
              </label>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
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
                <span>
                  Institutional {terms.programmeOutcomeShort} cross-course aggregation formula has been explicitly configured
                </span>
              </label>
            </div>

            <div className="flex justify-end items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowPolicyEditor(false)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingPolicy}
                onClick={() => void handleSavePolicy()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-950 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-900 disabled:opacity-50 dark:bg-indigo-600 cursor-pointer"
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
        <div className="space-y-4">
          {analytics.cloSummaries.map((clo) => {
            const expanded = Boolean(expandedCloIds[clo.cloId]);
            const linkedPos = course.programmeOutcomes.filter((po) =>
              clo.linkedProgrammeOutcomeIds.includes(po.id)
            );
            const latestMetSupersedesCumulative =
              isLatestSupersedes &&
              clo.cohortTargetPercent !== null &&
              clo.latestCohortAttainmentPercent !== null &&
              clo.latestCohortAttainmentPercent >= clo.cohortTargetPercent &&
              clo.cumulativeCohortAttainmentPercent !== null &&
              clo.cumulativeCohortAttainmentPercent < clo.cohortTargetPercent;

            return (
              <div
                key={clo.cloId}
                className="rounded-xl border border-slate-200 bg-white shadow-xs transition dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-indigo-950 px-2.5 py-0.5 text-xs font-bold tracking-wide text-white dark:bg-indigo-600">
                          {clo.cloCode}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium ${getStatusBadgeStyle(
                            latestMetSupersedesCumulative ? 'target_met_latest' : clo.statusCode
                          )}`}
                        >
                          {clo.statusCode === 'improvement_observed' && (
                            <TrendingUp className="h-3.5 w-3.5" />
                          )}
                          {(clo.statusCode === 'target_met_latest' ||
                            clo.statusCode === 'cumulative_target_met' ||
                            latestMetSupersedesCumulative) && (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          {!latestMetSupersedesCumulative &&
                            (clo.statusCode === 'below_target' ||
                              clo.statusCode === 'taught_not_assessed') && (
                              <AlertTriangle className="h-3.5 w-3.5" />
                            )}
                          {latestMetSupersedesCumulative
                            ? 'Target met on latest (supersedes prior gap)'
                            : clo.statusLabel}
                        </span>
                        {clo.reassessed && (
                          <span className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-800 ring-1 ring-teal-200 dark:bg-teal-950/50 dark:text-teal-200 dark:ring-teal-800">
                            Reassessed ({clo.assessmentTrend.length} assessments)
                          </span>
                        )}
                      </div>

                      <h3 className="mt-2 text-base font-semibold text-slate-900 dark:text-white">
                        {clo.shortDescription}
                      </h3>

                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                        <span>
                          Teaching coverage:{' '}
                          <strong className="text-slate-800 dark:text-slate-200">
                            {clo.teachingCompletedChaptersCount}/{clo.teachingTotalChaptersCount} chapters
                          </strong>
                        </span>
                        <span>
                          Approved assessment items:{' '}
                          <strong className="text-slate-800 dark:text-slate-200">
                            {clo.assessmentCoverageCount}
                          </strong>
                        </span>
                        <span>
                          Denominator:{' '}
                          <strong className="text-slate-800 dark:text-slate-200">
                            {clo.studentsWithValidEvidence} assessed
                          </strong>{' '}
                          of {clo.totalEnrolledActive} active
                          {clo.studentsWithoutEvidence > 0
                            ? ` · ${clo.studentsWithoutEvidence} without evidence`
                            : ''}
                          {clo.studentsAbsentCount > 0 ? ` · ${clo.studentsAbsentCount} absent` : ''}
                          {clo.withdrawnCount > 0 ? ` · ${clo.withdrawnCount} withdrawn` : ''}
                        </span>
                      </div>
                    </div>

                    {/* Right Metric Summary */}
                    <div className="flex flex-wrap items-center gap-4">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-right dark:border-slate-700 dark:bg-slate-800/60">
                        <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          Latest Attainment {isLatestSupersedes ? '(Primary)' : ''}
                        </div>
                        <div className="mt-0.5 text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                          {clo.latestCohortAttainmentPercent !== null
                            ? `${roundDisplay(clo.latestCohortAttainmentPercent)}%`
                            : '—'}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {clo.studentsWithValidEvidence > 0 && clo.individualThresholdPercent !== null
                            ? `${clo.studentsMeetingLatestThreshold}/${clo.studentsWithValidEvidence} ≥ ${clo.individualThresholdPercent}%`
                            : clo.averageLatestScorePercent !== null
                              ? `Avg ${roundDisplay(clo.averageLatestScorePercent)}%`
                              : 'No evidence yet'}
                        </div>
                      </div>

                      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-right dark:border-slate-700 dark:bg-slate-800/60">
                        <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          Cumulative {isLatestSupersedes ? '(Ref.)' : ''}
                        </div>
                        <div className="mt-0.5 text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                          {clo.cumulativeCohortAttainmentPercent !== null
                            ? `${roundDisplay(clo.cumulativeCohortAttainmentPercent)}%`
                            : '—'}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {clo.averageCumulativeScorePercent !== null
                            ? `Avg ${roundDisplay(clo.averageCumulativeScorePercent)}%`
                            : '—'}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleCloExpand(clo.cloId)}
                        className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                        aria-label={`Toggle details for ${clo.cloCode}`}
                      >
                        {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Progression mini-strip when reassessed */}
                  {clo.assessmentTrend.length > 0 && (
                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Assessment Timeline:
                      </span>
                      {clo.assessmentTrend.map((pt, idx) => (
                        <React.Fragment key={pt.assessmentId}>
                          {idx > 0 && <span className="text-slate-400">→</span>}
                          <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-1 text-xs text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                            <span className="font-medium">{pt.assessmentName}</span>
                            <span className="text-slate-500">(Wk {pt.academicWeek})</span>
                            <strong className="tabular-nums text-indigo-900 dark:text-indigo-300">
                              Avg {roundDisplay(pt.averagePercent)}%
                            </strong>
                            {pt.attainmentPercent !== null && (
                              <span className="text-teal-700 dark:text-teal-300">
                                · {roundDisplay(pt.attainmentPercent)}% met
                              </span>
                            )}
                          </span>
                        </React.Fragment>
                      ))}
                    </div>
                  )}
                </div>

                {/* Expanded Verbatim Wording & Evidence Provenance */}
                {expanded && (
                  <div className="border-t border-slate-200 bg-slate-50/70 px-5 py-4 text-xs dark:border-slate-800 dark:bg-slate-950/50">
                    <div className="grid gap-4 lg:grid-cols-2">
                      <div>
                        <div className="font-semibold uppercase tracking-wide text-slate-500">
                          Official Verbatim {terms.syllabusLabel} Wording
                        </div>
                        <p className="mt-1.5 rounded-lg border border-slate-200 bg-white p-3 text-sm leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                          {clo.officialWording}
                        </p>

                        <div className="mt-3 font-semibold uppercase tracking-wide text-slate-500">
                          Aligned {terms.programmeOutcomeLabel}
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {linkedPos.length === 0 ? (
                            <span className="text-slate-500">No {terms.programmeOutcomeShort}s linked.</span>
                          ) : (
                            linkedPos.map((po) => {
                              const grp = course.outcomeGroups.find((g) => g.id === po.groupId);
                              return (
                                <span
                                  key={po.id}
                                  className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-medium text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200"
                                >
                                  {grp ? `${grp.name}: ` : ''}
                                  {po.displayCode}
                                </span>
                              );
                            })
                          )}
                        </div>
                      </div>

                      <div>
                        <div className="font-semibold uppercase tracking-wide text-slate-500">
                          Approved Assessment Evidence Items ({clo.evidenceItems.length})
                        </div>
                        {clo.evidenceItems.length === 0 ? (
                          <div className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                            No approved examination exercises or rubric criteria are currently mapped to{' '}
                            {clo.cloCode}. Go to the <strong>Assessments</strong> tab to map exercises and
                            prevent assessment gaps.
                          </div>
                        ) : (
                          <ul className="mt-1.5 space-y-1.5">
                            {clo.evidenceItems.map((ev) => (
                              <li
                                key={`${ev.assessmentId}-${ev.itemId}`}
                                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900"
                              >
                                <div>
                                  <span className="font-semibold text-slate-900 dark:text-white">
                                    {ev.assessmentName}
                                  </span>{' '}
                                  · {ev.itemLabel}
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="tabular-nums font-medium text-slate-700 dark:text-slate-300">
                                    {ev.allocatedMaxMarks} pts
                                  </span>
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                      ev.measurementType === 'direct'
                                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                        : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                                    }`}
                                  >
                                    {ev.measurementType === 'direct' ? 'Direct' : 'Estimated Split'}
                                  </span>
                                </div>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* SUB-TAB 2: CLASS-WIDE STUDENT × CLO PERFORMANCE MATRIX */}
      {subTab === 'student_matrix' && (
        <div className="space-y-4">
          {/* Privacy & Filter Controls */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={matrixSearch}
                    onChange={(e) => setMatrixSearch(e.target.value)}
                    placeholder="Search student or ID…"
                    className="rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>

                <select
                  value={filterCloId}
                  onChange={(e) => setFilterCloId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="ALL">All {terms.outcomeCodePrefix}s</option>
                  {course.clos.map((c) => (
                    <option key={c.id} value={c.id}>
                      Focus {c.code}
                    </option>
                  ))}
                </select>

                <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyGaps}
                    onChange={(e) => setOnlyGaps(e.target.checked)}
                    className="rounded border-slate-300 text-rose-600"
                  />
                  Show learning gaps only
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
                  {(
                    [
                      ['latest', 'Latest'],
                      ['cumulative', 'Cumulative'],
                      ['delta', 'Change (pp)'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setMatrixMode(val)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                        matrixMode === val
                          ? 'bg-white text-indigo-950 shadow-xs dark:bg-slate-900 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setMaskStudentNames((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                    maskStudentNames
                      ? 'border-teal-300 bg-teal-50 text-teal-800 dark:border-teal-700 dark:bg-teal-950/40 dark:text-teal-200'
                      : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {maskStudentNames ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {maskStudentNames ? 'Names Masked (Projector Safe)' : 'Mask Names for Projection'}
                </button>
              </div>
            </div>

            <div className="mt-2.5 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <Info className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
              <span>
                {terms.educatorSingular}-only matrix. Avoid projecting individual student names in front of the class — use
                <strong> Mask Names for Projection</strong> when displaying on a classroom screen.
              </span>
            </div>
          </div>

          {/* Matrix Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
                  <th className="sticky left-0 z-10 bg-slate-50 px-3 py-2.5 font-semibold text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                    Student
                  </th>
                  {course.clos.map((c) => (
                    <th
                      key={c.id}
                      className="px-2.5 py-2.5 text-center font-semibold text-slate-700 dark:text-slate-300"
                      title={c.officialWording}
                    >
                      {c.code}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {activeStudentsList.map((stu, idx) => (
                  <tr
                    key={stu.studentUserId}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="sticky left-0 z-10 bg-white px-3 py-2 dark:bg-slate-900">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedStudentUid(
                            selectedStudentUid === stu.studentUserId ? null : stu.studentUserId
                          )
                        }
                        className="text-left hover:text-indigo-700 dark:hover:text-indigo-300 cursor-pointer"
                      >
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {maskStudentNames ? `Student #${idx + 1}` : stu.fullName}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {maskStudentNames ? 'ID Masked' : stu.studentId}
                        </div>
                      </button>
                    </td>

                    {course.clos.map((clo) => {
                      const cell = stu.cloMap[clo.id];
                      if (!cell || cell.hasInsufficientEvidence) {
                        return (
                          <td key={clo.id} className="px-2 py-2 text-center">
                            <span className="inline-block rounded bg-slate-100 px-2 py-1 text-[11px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                              No evid.
                            </span>
                          </td>
                        );
                      }

                      if (matrixMode === 'delta') {
                        const d = cell.improvementDeltaPoints;
                        if (d === null) {
                          return (
                            <td key={clo.id} className="px-2 py-2 text-center">
                              <span
                                title="Only 1 assessment recorded so far — reassess to measure percentage-point change"
                                className="inline-block rounded bg-slate-100 px-2 py-1 text-[11px] text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                              >
                                1 assessment
                              </span>
                            </td>
                          );
                        }
                        const pos = d > 0;
                        const neg = d < 0;
                        return (
                          <td key={clo.id} className="px-2 py-2 text-center">
                            <span
                              className={`inline-block rounded px-2 py-1 font-semibold tabular-nums ${
                                pos
                                  ? 'bg-teal-50 text-teal-800 ring-1 ring-teal-200 dark:bg-teal-950/50 dark:text-teal-200'
                                  : neg
                                    ? 'bg-rose-50 text-rose-800 ring-1 ring-rose-200 dark:bg-rose-950/50 dark:text-rose-200'
                                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              {pos ? '+' : ''}
                              {roundDisplay(d)} pp
                            </span>
                          </td>
                        );
                      }

                      const score =
                        matrixMode === 'latest' ? cell.latestPercent : cell.cumulativePercent;
                      const met =
                        matrixMode === 'latest'
                          ? cell.meetsThresholdOnLatest
                          : isLatestSupersedes && cell.meetsThresholdOnLatest === true
                            ? true
                            : cell.meetsThresholdOnCumulative;
                      const supersededNote =
                        isLatestSupersedes &&
                        cell.meetsThresholdOnLatest === true &&
                        cell.meetsThresholdOnCumulative === false;

                      return (
                        <td key={clo.id} className="px-2 py-2 text-center">
                          <div
                            title={
                              supersededNote
                                ? 'Latest reassessment met threshold and supersedes earlier gap under active policy'
                                : undefined
                            }
                            className={`inline-flex flex-col items-center rounded px-2 py-1 tabular-nums ${
                              met === true
                                ? 'bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-800'
                                : met === false
                                  ? 'bg-rose-50 text-rose-900 ring-1 ring-rose-200 dark:bg-rose-950/40 dark:text-rose-200 dark:ring-rose-800'
                                  : 'bg-indigo-50 text-indigo-900 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-200'
                            }`}
                          >
                            <span className="font-bold">
                              {score !== null ? `${roundDisplay(score)}%` : '—'}
                            </span>
                            <span className="text-[9px] font-medium uppercase">
                              {supersededNote
                                ? 'Latest Met'
                                : met === true
                                  ? 'Met'
                                  : met === false
                                    ? 'Gap'
                                    : 'Desc.'}
                              {cell.hasAllocatedEstimate ? ' · Est' : ''}
                              {cell.hasGroupEvidence ? ' · Grp' : ''}
                            </span>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Inline Student Drill-down */}
          {selectedStudentDetail && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 dark:border-indigo-900 dark:bg-indigo-950/20">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Evidence Drill-Down:{' '}
                    {maskStudentNames ? 'Selected Student (Masked)' : selectedStudentDetail.fullName} (
                    {maskStudentNames ? 'ID Masked' : selectedStudentDetail.studentId})
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Showing deterministic {terms.outcomeCodePrefix} evidence derived from approved exercise-level marks.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedStudentUid(null)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
                >
                  Close
                </button>
              </div>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {Object.values(selectedStudentDetail.cloMap).map((c) => (
                  <div
                    key={c.cloId}
                    className="rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-indigo-950 dark:text-indigo-300">{c.cloCode}</span>
                      <span className="font-medium text-slate-600 dark:text-slate-400">
                        {isLatestSupersedes &&
                        c.meetsThresholdOnLatest === true &&
                        c.meetsThresholdOnCumulative === false
                          ? 'Met on latest'
                          : c.statusLabel}
                      </span>
                    </div>
                    <div className="mt-1.5 text-slate-700 dark:text-slate-300">
                      Latest:{' '}
                      <strong>
                        {c.latestPercent !== null ? `${roundDisplay(c.latestPercent)}%` : 'No evidence'}
                      </strong>{' '}
                      · Cumul.:{' '}
                      <strong>
                        {c.cumulativePercent !== null ? `${roundDisplay(c.cumulativePercent)}%` : '—'}
                      </strong>
                    </div>
                    {c.assessmentHistory.length > 0 && (
                      <div className="mt-1.5 space-y-0.5 text-[11px] text-slate-500">
                        {c.assessmentHistory.map((h) => (
                          <div key={h.assessmentId}>
                            {h.assessmentName}: {h.earnedMarks}/{h.maxMarks} ({roundDisplay(h.percent)}%)
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: SO / PLO COURSE CONTRIBUTION */}
      {subTab === 'programme_outcomes' && (
        <div className="space-y-5">
          {!course.attainmentPolicy.programmeAggregationConfigured && (
            <div className="flex items-start gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs text-indigo-950 dark:border-indigo-900/60 dark:bg-indigo-950/30 dark:text-indigo-100">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-700 dark:text-indigo-300" />
              <div>
                <div className="font-semibold">
                  {terms.courseSingular}-Level Contribution View — No Fabricated Institutional Attainment
                </div>
                <p className="mt-1 leading-relaxed text-indigo-900/90 dark:text-indigo-200">
                  This {terms.courseSingular.toLowerCase()} contributes aligned {terms.outcomeCodePrefix} evidence to the{' '}
                  {terms.programmeOutcomeLabel} below. Because no institutional cross-course aggregation
                  formula is configured in Attainment Policy, ConceptLens transparently reports linked{' '}
                  {terms.outcomeCodePrefix} performance instead of inventing a single unofficial programme attainment percentage.
                </p>
              </div>
            </div>
          )}

          {poGroupsWithItems.length === 0 || analytics.programmeOutcomeContributions.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              No {terms.programmeOutcomeLabel} are configured for this {terms.courseSingular.toLowerCase()}.
            </div>
          ) : (
            poGroupsWithItems.map(({ group, items }) => (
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
                          {po.assessedLinkedCloCount}/{po.linkedCloIds.length} linked {terms.outcomeCodePrefix}s assessed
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
            ))
          )}
        </div>
      )}
    </div>
  );
};
