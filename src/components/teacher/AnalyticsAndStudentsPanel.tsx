import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  BarChart3,
  Brain,
  ChevronDown,
  ChevronUp,
  Database,
  Info,
  ListChecks,
  Lock,
  Search,
  Sparkles,
  Target,
  UserCheck,
  Users,
} from 'lucide-react';
import { EVIDENCE_STATE_META } from '../EvidenceBadge';
import { MathText } from '../MathText';
import type {
  AiLearningInsight,
  ClassMisconceptionSummary,
  ClassroomAnalyticsReport,
  ClassroomSession,
  EvidenceState,
} from '../../types/domain';
import { tooltipStyle, useChartTheme } from '../../design/chartTheme';
import {
  Callout,
  DataFrame,
  EmptyState,
  Overline,
  PageHeader,
  SectionCard,
  StatCard,
  cn,
} from '../../design/components';
import { Badge, type BadgeTone } from '../../design/ui/Badge';
import { Button } from '../../design/ui/Button';
import { Input } from '../../design/ui/Input';
import { Tabs } from '../../design/ui/Tabs';
import { useT } from '../../i18n/t';

interface AnalyticsAndStudentsPanelProps {
  view: 'analytics' | 'students';
  session: ClassroomSession;
  report: ClassroomAnalyticsReport | null;
  analyticsMode: 'live' | 'synthetic_demo';
  onChangeMode: (mode: 'live' | 'synthetic_demo') => void;
  selectedStudentId: string | null;
  onSelectStudent: (participantId: string) => void;
  onJumpToStudent: (participantId: string) => void;
  onStartIntervention: (summary: ClassMisconceptionSummary) => void;
  getAuthHeaders: () => Promise<Record<string, string>>;
}

/** Evidence state → heat token (red = strongest misconception signal, teal = improvement). */
const EVIDENCE_HEAT: Record<EvidenceState, string> = {
  repeated_indication: 'bg-heat-0 text-heat-text',
  preliminary_indication: 'bg-heat-1 text-heat-text',
  mixed_evidence: 'bg-heat-2 text-heat-text',
  further_assessment_recommended: 'bg-subtle text-muted',
  improvement_observed: 'bg-heat-4 text-heat-text',
  insufficient_evidence: 'bg-not-graded-soft text-faint',
};

const EVIDENCE_TONE: Record<EvidenceState, BadgeTone> = {
  repeated_indication: 'gap',
  preliminary_indication: 'partial',
  mixed_evidence: 'descriptive',
  further_assessment_recommended: 'neutral',
  improvement_observed: 'attained',
  insufficient_evidence: 'not-graded',
};

const LEGEND_STATES: EvidenceState[] = [
  'repeated_indication',
  'preliminary_indication',
  'mixed_evidence',
  'improvement_observed',
  'insufficient_evidence',
];

export const AnalyticsAndStudentsPanel: React.FC<AnalyticsAndStudentsPanelProps> = ({
  view,
  session,
  report,
  analyticsMode,
  onChangeMode,
  selectedStudentId,
  onSelectStudent,
  onJumpToStudent,
  onStartIntervention,
  getAuthHeaders,
}) => {
  const t = useT();
  const chart = useChartTheme();
  const [aiInsight, setAiInsight] = useState<AiLearningInsight | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [expandedProvenance, setExpandedProvenance] = useState<Record<string, boolean>>({});
  const [studentSearch, setStudentSearch] = useState('');

  const activeStudent = useMemo(() => {
    if (!report || report.studentAnalytics.length === 0) return null;
    if (selectedStudentId) {
      const found = report.studentAnalytics.find((s) => s.participantId === selectedStudentId);
      if (found) return found;
    }
    return report.studentAnalytics[0];
  }, [report, selectedStudentId]);

  const filteredStudents = useMemo(() => {
    if (!report) return [];
    const q = studentSearch.trim().toLowerCase();
    if (!q) return report.studentAnalytics;
    return report.studentAnalytics.filter((s) => s.displayName.toLowerCase().includes(q));
  }, [report, studentSearch]);

  const handleRequestAiInsights = async () => {
    setAiError(null);
    setAiLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/ai/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          sessionId: session.id,
          mode: analyticsMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate AI learning insights.');
      }
      setAiInsight(data.insight);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate AI insights right now.');
    } finally {
      setAiLoading(false);
    }
  };

  // Explicit dataset selector (never silently mix live & synthetic data)
  const datasetHeader = (
    <div className="space-y-4">
      <PageHeader
        eyebrow={view === 'analytics' ? t('Class analytics') : t('Teacher private view')}
        title={view === 'analytics' ? t('Classroom Learning Analytics') : t('Private Student Insights')}
        description={
          <>
            {view === 'analytics'
              ? t('Evidence-graded diagnostic overview for')
              : t('Private individual misconception provenance for')}{' '}
            <span className="font-medium text-ink">{session.title}</span>
          </>
        }
        actions={
          <Tabs
            variant="segmented"
            size="sm"
            label={t('Dataset')}
            value={analyticsMode}
            onChange={(mode) => {
              setAiInsight(null);
              onChangeMode(mode);
            }}
            items={[
              { value: 'live', label: t('Live Data'), icon: <Database /> },
              { value: 'synthetic_demo', label: t('Synthetic Demo (16)'), icon: <Users /> },
            ]}
          />
        }
      />

      {analyticsMode === 'synthetic_demo' && (
        <Callout tone="partial" icon={<Info />} title={t('Synthetic Demonstration Dataset Active')}>
          {t('Showing 16 simulated classroom participants across baseline questions and a post-intervention verification check. Synthetic data is strictly isolated and never merged with live student responses.')}
        </Callout>
      )}
    </div>
  );

  if (!report) {
    return (
      <div className="space-y-6">
        {datasetHeader}
        <div className="rounded-card border border-line bg-surface p-10 text-center text-sm text-muted shadow-raise" role="status">
          {t('Loading classroom analytics...')}
        </div>
      </div>
    );
  }

  // Empty live data state with helpful guidance
  if (report.totalResponses === 0) {
    return (
      <div className="space-y-6">
        {datasetHeader}
        <EmptyState
          icon={<BarChart3 />}
          title={t('No live responses recorded yet')}
          description={t('ConceptLens never invents classroom accuracy or misconception metrics when live student answers have not been collected. Publish a question in Live Classroom, or switch to the clearly labelled Synthetic Demo Dataset above to preview the diagnostic heatmap, provenance cards, and intervention analytics.')}
          action={
            <Button variant="outline" onClick={() => onChangeMode('synthetic_demo')}>
              <span>{t('Inspect Synthetic Demo Dataset')}</span>
            </Button>
          }
        />
      </div>
    );
  }

  // =========================================================================
  // VIEW 1: CLASSROOM LEARNING ANALYTICS
  // =========================================================================
  if (view === 'analytics') {
    const topicChartData = report.topicAccuracy.map((ta) => ({
      name:
        ta.learningObjective.length > 34
          ? `${ta.learningObjective.slice(0, 34)}…`
          : ta.learningObjective,
      fullObjective: ta.learningObjective,
      accuracy: ta.accuracyPercent,
      answered: ta.answered,
      correct: ta.correct,
    }));
    const detectedCount = report.misconceptionSummaries.filter((m) => m.studentsWithSupportingEvidence > 0).length;

    return (
      <div className="space-y-6">
        {datasetHeader}

        {/* KPI Strip */}
        <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label={t('Participants')}
            value={report.totalParticipants}
            icon={<Users />}
            tone="accent"
            hint={t('{n}% item completion rate', { n: report.participationRatePercent })}
          />
          <StatCard
            label={t('Overall Accuracy')}
            value={report.overallAccuracyPercent !== null ? report.overallAccuracyPercent : '—'}
            unit={report.overallAccuracyPercent !== null ? '%' : undefined}
            icon={<Target />}
            tone="attained"
            hint={t('Across {n} submitted responses', { n: report.totalResponses })}
          />
          <StatCard
            label={t('Questions Assessed')}
            value={report.totalQuestions}
            icon={<ListChecks />}
            tone="neutral"
            hint={t('{n} learning objectives', { n: report.learningObjectivesAssessed.length })}
          />
          <StatCard
            label={t('Misconceptions Detected')}
            value={detectedCount}
            icon={<Brain />}
            tone={detectedCount > 0 ? 'gap' : 'neutral'}
            hint={t('Deterministic evidence-graded signals')}
          />
        </div>

        {/* Class Misconception Summary + Action Triggers */}
        <SectionCard
          title={t('Class Misconception Summary')}
          description={t('Every count uses explicit assessed-student denominators. Click Investigate or Verify to launch a targeted closed-loop intervention.')}
          padded={false}
        >
          {report.misconceptionSummaries.length === 0 ? (
            <p className="m-0 p-5 text-sm text-muted">
              {t('No diagnostic misconceptions were triggered across the answered items.')}
            </p>
          ) : (
            <ul className="m-0 list-none divide-y divide-line p-0">
              {report.misconceptionSummaries.map((m) => {
                const share = m.studentsAssessed > 0 ? Math.round((m.studentsWithSupportingEvidence / m.studentsAssessed) * 100) : 0;
                return (
                  <li key={m.misconceptionId} className="flex flex-col gap-4 px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-semibold text-accent-text">{m.misconceptionId}</span>
                        <Badge size="sm" tone={share >= 40 ? 'gap' : share > 0 ? 'partial' : 'neutral'} className="tabular-nums">
                          {t('{n} of {total} assessed students', { n: m.studentsWithSupportingEvidence, total: m.studentsAssessed })}
                        </Badge>
                        {m.highConfidenceErrorCount > 0 && (
                          <Badge size="sm" tone="partial" className="tabular-nums">
                            {t('{n} high-confidence errors', { n: m.highConfidenceErrorCount })}
                          </Badge>
                        )}
                      </div>
                      <h4 className="m-0 text-[15px] font-semibold text-ink">{m.title}</h4>
                      <p className="m-0 text-sm leading-6 text-muted">{m.description}</p>
                      <dl className="m-0 flex flex-wrap gap-x-5 gap-y-1 pt-0.5 text-xs text-muted tabular-nums">
                        <div className="flex gap-1"><dt>{t('Repeated indication')}:</dt><dd className="m-0 font-semibold text-ink">{m.studentsWithRepeatedIndication}</dd></div>
                        <div className="flex gap-1"><dt>{t('Preliminary')}:</dt><dd className="m-0 font-semibold text-ink">{m.studentsWithPreliminaryIndication}</dd></div>
                        <div className="flex gap-1"><dt>{t('Mixed evidence')}:</dt><dd className="m-0 font-semibold text-ink">{m.studentsWithMixedEvidence}</dd></div>
                        <div className="flex gap-1"><dt>{t('Improvement observed')}:</dt><dd className="m-0 font-semibold text-attained">{m.studentsWithImprovementObserved}</dd></div>
                      </dl>
                    </div>
                    <div className="no-print shrink-0">
                      <Button variant="primary" size="sm" onClick={() => onStartIntervention(m)}>
                        <Target className="size-3.5" aria-hidden />
                        <span>{t('Investigate & Verify Understanding')}</span>
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </SectionCard>

        {/* Misconception × student heatmap */}
        {report.misconceptionSummaries.length > 0 && (
          <SectionCard
            title={t('Misconception Evidence Matrix (Teacher Private View)')}
            description={t('Every cell encodes evidence state with both color and text. Click any student row to inspect exact answer provenance.')}
          >
            <div className="space-y-3">
              <ul className="m-0 flex list-none flex-wrap items-center gap-x-4 gap-y-2 p-0 text-xs text-muted" aria-label={t('Legend')}>
                {LEGEND_STATES.map((state) => (
                  <li key={state} className="flex items-center gap-1.5">
                    <span className={cn('size-3 rounded-[4px] ring-1 ring-line ring-inset', EVIDENCE_HEAT[state])} aria-hidden />
                    <span>{t(EVIDENCE_STATE_META[state].label)}</span>
                  </li>
                ))}
              </ul>

              <DataFrame label={t('Misconception evidence matrix')} className="max-h-[520px]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-surface">
                    <tr className="border-b border-line text-muted">
                      <th scope="col" className="sticky left-0 z-20 bg-surface py-2.5 pr-4 pl-4 font-semibold">{t('Student')}</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-semibold">{t('Accuracy')}</th>
                      {report.misconceptionSummaries.map((m) => (
                        <th key={m.misconceptionId} scope="col" className="min-w-[132px] px-2 py-2.5 font-semibold">
                          <span className="block max-w-[170px] truncate" title={m.title}>
                            {m.title}
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {report.studentAnalytics.map((student) => (
                      <tr key={student.participantId} className="transition-colors hover:bg-hover">
                        <th scope="row" className="sticky left-0 z-[1] bg-surface py-2 pr-4 pl-4 font-normal">
                          <button
                            type="button"
                            onClick={() => onJumpToStudent(student.participantId)}
                            className="text-left font-medium whitespace-nowrap text-accent-text hover:underline"
                          >
                            {student.displayName}
                          </button>
                        </th>
                        <td className="px-3 py-2 text-right font-mono text-ink tabular-nums">
                          {student.accuracyPercent !== null ? `${student.accuracyPercent}%` : '—'}
                        </td>
                        {report.misconceptionSummaries.map((m) => {
                          const ev = student.misconceptions.find(
                            (item) => item.misconceptionId === m.misconceptionId
                          );
                          const state = ev?.evidenceState ?? 'insufficient_evidence';
                          const meta = EVIDENCE_STATE_META[state];
                          return (
                            <td key={m.misconceptionId} className="px-1.5 py-1.5">
                              <button
                                type="button"
                                onClick={() => onJumpToStudent(student.participantId)}
                                title={`${student.displayName} — ${m.title}: ${t(meta.label)}`}
                                className={cn(
                                  'w-full rounded-[6px] px-2 py-1.5 text-left font-medium whitespace-nowrap transition-[filter] hover:brightness-95',
                                  EVIDENCE_HEAT[state],
                                )}
                              >
                                {t(meta.shortLabel)}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </DataFrame>
            </div>
          </SectionCard>
        )}

        {/* Topic Accuracy Chart + Question Distributions */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <SectionCard
            className="lg:col-span-5"
            title={t('Accuracy by Learning Objective')}
            description={t('Percentage of accurate responses grouped by curriculum objective.')}
          >
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topicChartData} layout="vertical" margin={{ left: 4, right: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} horizontal={false} />
                  <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: chart.axis }} stroke={chart.grid} />
                  <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 11, fill: chart.axis }} stroke={chart.grid} />
                  <Tooltip
                    contentStyle={tooltipStyle(chart)}
                    cursor={{ fill: chart.grid, opacity: 0.4 }}
                    formatter={(value) => [`${value ?? 0}%`, t('Accuracy')]}
                    labelFormatter={(_label, payload) =>
                      payload?.[0]?.payload?.fullObjective ?? ''
                    }
                  />
                  <Bar dataKey="accuracy" radius={[0, 6, 6, 0]} maxBarSize={28}>
                    {topicChartData.map((entry, idx) => (
                      <Cell
                        key={idx}
                        fill={entry.accuracy >= 75 ? chart.attained : entry.accuracy >= 50 ? chart.series[0] : chart.partial}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>

          <SectionCard className="lg:col-span-7" title={t('Per-Question Option Distribution')} padded={false}>
            <div className="scroll-thin max-h-[360px] divide-y divide-line overflow-y-auto">
              {report.questionAnalytics.map((qa, qIdx) => (
                <div key={qa.question.id} className="space-y-2.5 px-5 py-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="min-w-0 text-sm font-medium text-ink">
                      <span className="mr-2 font-mono text-xs text-faint">Q{qIdx + 1}</span>
                      <MathText text={qa.question.text} />
                    </div>
                    <span className="shrink-0 text-xs font-semibold text-muted tabular-nums">
                      {qa.accuracyPercent !== null ? t('{n}% accurate', { n: qa.accuracyPercent }) : t('No responses')} ·{' '}
                      {t('{n}/{total} answered', { n: qa.totalResponses, total: report.totalParticipants })}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {qa.optionBreakdown.map((item, oIdx) => (
                      <div key={item.option.id} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="min-w-0 truncate text-ink">
                            <span className="font-mono text-faint">{String.fromCharCode(65 + oIdx)}.</span> <MathText text={item.option.text} />
                            {item.option.isCorrect && (
                              <span className="ml-1.5 font-semibold text-attained">({t('Correct')})</span>
                            )}
                            {item.option.misconceptionId && (
                              <span className="ml-1.5 font-mono text-[11px] text-accent-text">
                                [{item.option.misconceptionId}]
                              </span>
                            )}
                          </span>
                          <span className="shrink-0 font-mono text-muted tabular-nums">
                            {item.count} ({item.percentage}%)
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-subtle">
                          <div
                            className={cn(
                              'h-full rounded-full',
                              item.option.isCorrect
                                ? 'bg-attained'
                                : item.option.diagnosticStatus === 'diagnostic'
                                  ? 'bg-gap'
                                  : 'bg-line-strong',
                            )}
                            style={{ width: `${item.percentage}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </SectionCard>
        </div>

        {/* Anonymized AI Learning Insights */}
        <SectionCard
          title={
            <span className="inline-flex items-center gap-2">
              <Sparkles className="size-4 text-accent-text" aria-hidden />
              {t('AI-Assisted Instructional Summary (Anonymized Aggregate Only)')}
            </span>
          }
          description={t('Sends strictly anonymized class misconception counts to Gemini — zero student names or personal identifiers leave ConceptLens.')}
          actions={
            <Button variant="primary" size="sm" className="no-print" disabled={aiLoading} onClick={() => void handleRequestAiInsights()}>
              <Sparkles className="size-4" aria-hidden />
              <span>{aiLoading ? t('Synthesizing Insights...') : t('Generate Anonymized AI Insights')}</span>
            </Button>
          }
        >
          {aiError && (
            <Callout tone="gap" icon={<AlertCircle />}>
              {aiError}
            </Callout>
          )}

          {!aiInsight && !aiError && (
            <p className="m-0 text-sm text-muted">
              {t('Generate a summary to see an observation, interpretation and recommended intervention for this class.')}
            </p>
          )}

          {aiInsight && (
            <div className={cn('grid grid-cols-1 gap-5 text-sm md:grid-cols-2', aiError && 'mt-4')}>
              <div className="space-y-4">
                <InsightBlock label={t('Observation')} accent>
                  <p className="m-0 leading-6 text-ink">{aiInsight.observation}</p>
                </InsightBlock>
                <InsightBlock label={t('Supporting Evidence')}>
                  <ul className="m-0 list-disc space-y-1 pl-5 text-muted">
                    {aiInsight.supportingEvidence.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </InsightBlock>
                <InsightBlock label={t('Possible Interpretation (Non-Diagnostic Hypothesis)')}>
                  <p className="m-0 leading-6 text-muted">{aiInsight.possibleInterpretation}</p>
                </InsightBlock>
              </div>
              <div className="space-y-4">
                <div className="rounded-control border border-attained/20 bg-attained-soft p-3.5">
                  <Overline className="text-attained">{t('Recommended Classroom Intervention')}</Overline>
                  <p className="m-0 mt-1 leading-6 text-ink">{aiInsight.recommendedIntervention}</p>
                </div>
                <InsightBlock label={t('Verification Strategy')}>
                  <p className="m-0 leading-6 text-muted">{aiInsight.verificationStrategy}</p>
                </InsightBlock>
                {aiInsight.suggestedExercises.length > 0 && (
                  <InsightBlock label={t('Targeted Practice Prompts')}>
                    <ul className="m-0 list-disc space-y-1 pl-5 text-muted">
                      {aiInsight.suggestedExercises.map((ex, idx) => (
                        <li key={idx}>{ex}</li>
                      ))}
                    </ul>
                  </InsightBlock>
                )}
              </div>
            </div>
          )}
        </SectionCard>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: PRIVATE STUDENT INSIGHTS & PROVENANCE
  // =========================================================================
  return (
    <div className="space-y-6">
      {datasetHeader}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Student list (table) */}
        <div className="space-y-3 lg:col-span-5 xl:col-span-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
            <Input
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              placeholder={t('Filter participants...')}
              aria-label={t('Filter participants...')}
              className="pl-9"
            />
          </div>

          <DataFrame label={t('Participants')} className="max-h-[560px] shadow-raise">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead className="sticky top-0 z-10 bg-surface">
                <tr className="border-b border-line text-xs text-muted">
                  <th scope="col" className="px-3 py-2 font-semibold">{t('Student')}</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">{t('Accurate')}</th>
                  <th scope="col" className="px-3 py-2 font-semibold">{t('Signal')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredStudents.map((s) => {
                  const isSelected = activeStudent?.participantId === s.participantId;
                  const topFlag = s.misconceptions.find(
                    (m) =>
                      m.evidenceState === 'repeated_indication' ||
                      m.evidenceState === 'preliminary_indication' ||
                      m.evidenceState === 'improvement_observed'
                  );
                  return (
                    <tr
                      key={s.participantId}
                      aria-selected={isSelected}
                      onClick={() => onSelectStudent(s.participantId)}
                      className={cn('cursor-pointer transition-colors', isSelected ? 'bg-accent-soft' : 'hover:bg-hover')}
                    >
                      <td className="px-3 py-2.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectStudent(s.participantId);
                          }}
                          className={cn('block max-w-[11rem] truncate text-left font-medium', isSelected ? 'text-accent-text' : 'text-ink')}
                        >
                          {s.displayName}
                        </button>
                        <span className="block text-[11px] text-faint tabular-nums">
                          {t('{n} unanswered', { n: s.unansweredCount })}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-ink tabular-nums">
                        {s.correctCount}/{s.answeredCount}
                      </td>
                      <td className="px-3 py-2.5">
                        {topFlag ? (
                          <Badge size="sm" tone={EVIDENCE_TONE[topFlag.evidenceState]}>
                            {t(EVIDENCE_STATE_META[topFlag.evidenceState].shortLabel)}
                          </Badge>
                        ) : (
                          <span className="text-faint">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </DataFrame>
        </div>

        {/* Selected Student Provenance Detail */}
        <div className="space-y-6 lg:col-span-7 xl:col-span-8">
          {activeStudent ? (
            <>
              <SectionCard>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="hidden size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-text">
                      <UserCheck className="size-5" aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <h3 className="m-0 truncate text-lg font-semibold text-ink">{activeStudent.displayName}</h3>
                      <p className="m-0 flex items-center gap-1 text-xs text-muted">
                        <Lock className="size-3" aria-hidden />
                        {t('Private educator view · Never projected or shown to other students')}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-2xl font-semibold tracking-tight text-ink tabular-nums">
                      {activeStudent.accuracyPercent !== null
                        ? `${activeStudent.accuracyPercent}%`
                        : '—'}
                    </span>
                    <p className="m-0 text-xs text-muted tabular-nums">
                      {t('{correct} correct · {incorrect} incorrect · {unanswered} unanswered', {
                        correct: activeStudent.correctCount,
                        incorrect: activeStudent.incorrectCount,
                        unanswered: activeStudent.unansweredCount,
                      })}
                    </p>
                  </div>
                </div>

                {/* Confidence quadrant */}
                <div className="mt-5 grid grid-cols-2 gap-3 border-t border-line pt-4 text-xs sm:grid-cols-4">
                  <QuadrantTile label={t('Correct · High Confidence')} value={activeStudent.confidenceBreakdown.correctHigh} tone="attained" />
                  <QuadrantTile label={t('Correct · Uncertain')} value={activeStudent.confidenceBreakdown.correctLow} />
                  <QuadrantTile label={t('Incorrect · High Confidence')} value={activeStudent.confidenceBreakdown.incorrectHigh} tone="partial" />
                  <QuadrantTile label={t('Incorrect · Uncertain')} value={activeStudent.confidenceBreakdown.incorrectLow} />
                </div>
              </SectionCard>

              <SectionCard
                title={t('Misconception Evidence & Response Provenance')}
                description={t('Every signal is grounded in specific student answers — never opaque scores or permanent labels.')}
              >
                {activeStudent.misconceptions.length === 0 ? (
                  <p className="m-0 text-sm text-muted">
                    {t('No misconception signals observed for this participant across answered items.')}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {activeStudent.misconceptions.map((ev) => {
                      const key = `${activeStudent.participantId}-${ev.misconceptionId}`;
                      const open = Boolean(expandedProvenance[key]);
                      return (
                        <div key={ev.misconceptionId} className="print-break-inside-avoid space-y-2.5 rounded-control border border-line p-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 space-y-1.5">
                              <Badge tone={EVIDENCE_TONE[ev.evidenceState]}>{t(EVIDENCE_STATE_META[ev.evidenceState].label)}</Badge>
                              <h5 className="m-0 text-sm font-semibold text-ink">{ev.misconceptionTitle}</h5>
                              <p className="m-0 text-xs text-muted tabular-nums">
                                {t('Supporting distinct items: {n}', { n: ev.supportingDistinctQuestions })} ·{' '}
                                {t('Accurate relevant items: {n}', { n: ev.correctRelevantQuestions })}
                                {ev.verificationCorrectCount > 0 &&
                                  ` · ${t('Post-intervention verification accurate: {n}', { n: ev.verificationCorrectCount })}`}
                              </p>
                            </div>

                            <Button
                              variant="outline"
                              size="sm"
                              className="no-print"
                              aria-expanded={open}
                              onClick={() =>
                                setExpandedProvenance((prev) => ({ ...prev, [key]: !open }))
                              }
                            >
                              {open ? <ChevronUp className="size-3.5" aria-hidden /> : <ChevronDown className="size-3.5" aria-hidden />}
                              <span>{open ? t('Hide Evidence') : t('Inspect Provenance ({n})', { n: ev.provenance.length })}</span>
                            </Button>
                          </div>

                          <p className="m-0 text-xs leading-5 text-muted">
                            <strong className="font-semibold text-ink">{t('Suggested next step')}:</strong>{' '}
                            {ev.recommendedIntervention}
                          </p>

                          {open && (
                            <ol className="m-0 mt-3 list-none space-y-2 border-t border-line p-0 pt-3">
                              {ev.provenance.map((p) => (
                                <li key={p.responseId} className="space-y-1.5 rounded-control bg-subtle/60 p-3 text-xs">
                                  <div className="flex flex-wrap items-start gap-1.5 font-medium text-ink">
                                    {p.isVerification && <Badge size="sm" tone="formative">{t('Verification')}</Badge>}
                                    <MathText text={p.questionText} />
                                  </div>
                                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted">
                                    <span>
                                      {t('Selected')}:{' '}
                                      <strong className={p.isCorrect ? 'text-attained' : 'text-gap'}>
                                        <MathText text={p.selectedOptionText} />
                                      </strong>
                                    </span>
                                    <span>
                                      {t('Correct answer')}: <MathText text={p.correctOptionText} />
                                    </span>
                                    {p.confidence && (
                                      <span>{t('Confidence')}: {p.confidence.replace('_', ' ')}</span>
                                    )}
                                  </div>
                                </li>
                              ))}
                            </ol>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </SectionCard>
            </>
          ) : (
            <EmptyState icon={<UserCheck />} title={t('Select a student to view private evidence provenance.')} />
          )}
        </div>
      </div>
    </div>
  );
};

function InsightBlock({ label, accent, children }: { label: React.ReactNode; accent?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <Overline className={accent ? 'text-accent-text' : undefined}>{label}</Overline>
      <div className="mt-1">{children}</div>
    </div>
  );
}

function QuadrantTile({ label, value, tone }: { label: React.ReactNode; value: number; tone?: 'attained' | 'partial' }) {
  return (
    <div
      className={cn(
        'rounded-control border p-3',
        tone === 'attained' ? 'border-attained/20 bg-attained-soft' : tone === 'partial' ? 'border-partial/20 bg-partial-soft' : 'border-line bg-subtle/60',
      )}
    >
      <p className={cn('m-0 font-medium', tone === 'attained' ? 'text-attained' : tone === 'partial' ? 'text-partial' : 'text-muted')}>{label}</p>
      <p className="m-0 mt-1 text-xl font-semibold text-ink tabular-nums">{value}</p>
    </div>
  );
}
