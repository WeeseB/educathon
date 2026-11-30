import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  Database,
  GitCompareArrows,
  Info,
  Play,
  Sparkles,
  Target,
  TrendingUp,
  Users,
} from 'lucide-react';
import { BUILTIN_MISCONCEPTIONS } from '../../data/curatedQuestions';
import { MathText } from '../MathText';
import type {
  ClassMisconceptionSummary,
  ClassroomAnalyticsReport,
  ClassroomSession,
  DiagnosticQuestion,
} from '../../types/domain';
import { tooltipStyle, useChartTheme } from '../../design/chartTheme';
import { Callout, DataFrame, EmptyState, PageHeader, SectionCard, SelectField, StatCard, cn } from '../../design/components';
import { Badge } from '../../design/ui/Badge';
import { Button } from '../../design/ui/Button';
import { Input, Textarea } from '../../design/ui/Input';
import { Tabs } from '../../design/ui/Tabs';
import { useT } from '../../i18n/t';

interface InterventionsPanelProps {
  session: ClassroomSession;
  report: ClassroomAnalyticsReport | null;
  analyticsMode: 'live' | 'synthetic_demo';
  onChangeMode: (mode: 'live' | 'synthetic_demo') => void;
  preselectedMisconception: ClassMisconceptionSummary | null;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onInterventionRegistered: (publishQuestionId?: string) => Promise<void>;
}

export const InterventionsPanel: React.FC<InterventionsPanelProps> = ({
  session,
  report,
  analyticsMode,
  onChangeMode,
  preselectedMisconception,
  getAuthHeaders,
  onInterventionRegistered,
}) => {
  const t = useT();
  const chart = useChartTheme();
  const availableMisconceptions =
    report && report.misconceptionSummaries.length > 0
      ? report.misconceptionSummaries
      : Object.values(BUILTIN_MISCONCEPTIONS)
          .filter((m) => m.subject.toLowerCase() === session.subject.toLowerCase())
          .map((m) => ({
            misconceptionId: m.id,
            title: m.title,
            description: m.description,
            learningObjective: m.learningObjective,
            recommendedIntervention: m.possibleIntervention,
            studentsAssessed: 0,
            studentsWithSupportingEvidence: 0,
            studentsWithPreliminaryIndication: 0,
            studentsWithRepeatedIndication: 0,
            studentsWithMixedEvidence: 0,
            studentsWithImprovementObserved: 0,
            highConfidenceErrorCount: 0,
          }));

  const [selectedId, setSelectedId] = useState<string>(
    preselectedMisconception?.misconceptionId ||
      availableMisconceptions[0]?.misconceptionId ||
      'MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT'
  );
  const [teachingNote, setTeachingNote] = useState(
    preselectedMisconception?.recommendedIntervention || ''
  );
  const [draftQuestion, setDraftQuestion] = useState<DiagnosticQuestion | null>(null);
  const [busy, setBusy] = useState<'generate' | 'register' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (preselectedMisconception) {
      setSelectedId(preselectedMisconception.misconceptionId);
      setTeachingNote(preselectedMisconception.recommendedIntervention);
      setDraftQuestion(null);
      setSuccess(null);
    }
  }, [preselectedMisconception]);

  const currentMisconception =
    availableMisconceptions.find((m) => m.misconceptionId === selectedId) ??
    availableMisconceptions[0];

  const handleGenerateVerification = async () => {
    if (!currentMisconception) return;
    setError(null);
    setSuccess(null);
    setBusy('generate');
    try {
      const headers = await getAuthHeaders();
      const evidenceSummaryText =
        currentMisconception.studentsAssessed > 0
          ? `${currentMisconception.studentsWithSupportingEvidence} of ${currentMisconception.studentsAssessed} assessed students showed supporting evidence (${currentMisconception.studentsWithRepeatedIndication} repeated, ${currentMisconception.studentsWithPreliminaryIndication} preliminary).`
          : `Teacher requested a verification item targeting ${currentMisconception.title}.`;

      const res = await fetch('/api/ai/intervention', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          sessionId: session.id,
          misconceptionId: currentMisconception.misconceptionId,
          misconceptionTitle: currentMisconception.title,
          learningObjective: currentMisconception.learningObjective,
          evidenceSummaryText,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate intervention verification question.');
      }
      if (data.teachingRecommendation && !teachingNote.trim()) {
        setTeachingNote(data.teachingRecommendation);
      }
      setDraftQuestion(data.verificationQuestion);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to generate verification question right now.'
      );
    } finally {
      setBusy(null);
    }
  };

  const handleRegisterIntervention = async (publishImmediately: boolean) => {
    if (!currentMisconception || !draftQuestion) return;
    setError(null);
    setSuccess(null);
    setBusy('register');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/sessions/${session.id}/interventions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          misconceptionId: currentMisconception.misconceptionId,
          misconceptionTitle: currentMisconception.title,
          learningObjective: currentMisconception.learningObjective,
          teachingNote:
            teachingNote.trim() ||
            currentMisconception.recommendedIntervention ||
            'Targeted conceptual intervention delivered before verification.',
          verificationQuestion: {
            ...draftQuestion,
            approved: true,
            isVerification: true,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not register intervention.');
      }
      const createdQuestionId = data.question?.id as string | undefined;
      await onInterventionRegistered(publishImmediately ? createdQuestionId : undefined);
      setSuccess(
        publishImmediately
          ? 'Intervention registered and verification question published live to student devices.'
          : 'Intervention registered and verification question added to your live session queue.'
      );
      setDraftQuestion(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register intervention.');
    } finally {
      setBusy(null);
    }
  };

  const comparisons = report?.interventionComparisons ?? [];

  const launched = Boolean(success) || comparisons.length > 0;
  const steps = [
    {
      n: 1,
      title: t('Launch intervention'),
      body: t('Pick a misconception, teach, then approve a fresh verification question.'),
      state: launched ? 'done' : 'current',
    },
    {
      n: 2,
      title: t('Verify understanding'),
      body: t('Compare the matched cohort before and after the verification item.'),
      state: comparisons.length > 0 ? 'current' : launched ? 'current' : 'upcoming',
    },
  ] as const;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t('Closed loop')}
        title={t('Closed-Loop Educational Interventions')}
        description={t('Address a surfaced misconception, generate a fresh verification question, and inspect matched-cohort before-and-after understanding.')}
        actions={
          <Tabs
            variant="segmented"
            size="sm"
            label={t('Dataset')}
            value={analyticsMode}
            onChange={(mode) => onChangeMode(mode)}
            items={[
              { value: 'live', label: t('Live Session'), icon: <Database /> },
              { value: 'synthetic_demo', label: t('Synthetic Demo Comparison'), icon: <Users /> },
            ]}
          />
        }
      />

      {/* Two-step stepper */}
      <ol className="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2" aria-label={t('Intervention steps')}>
        {steps.map((step) => (
          <li
            key={step.n}
            aria-current={step.state === 'current' ? 'step' : undefined}
            className={cn(
              'flex gap-3 rounded-card border bg-surface p-4 shadow-raise',
              step.state === 'current' ? 'border-accent/40' : 'border-line',
            )}
          >
            <span
              className={cn(
                'flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                step.state === 'done' && 'bg-accent text-accent-fg',
                step.state === 'current' && 'bg-accent-soft text-accent-text ring-1 ring-accent ring-inset',
                step.state === 'upcoming' && 'bg-subtle text-faint',
              )}
            >
              {step.state === 'done' ? <Check className="size-3.5" aria-hidden /> : step.n}
            </span>
            <div className="min-w-0">
              <p className="m-0 text-sm font-semibold text-ink">{step.title}</p>
              <p className="m-0 mt-0.5 text-xs leading-5 text-muted">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>

      {/* Step 1: Launch a New Targeted Intervention */}
      <SectionCard
        title={
          <span className="inline-flex items-center gap-2">
            <Target className="size-4 text-accent-text" aria-hidden />
            {t('Design & Verify a Targeted Intervention')}
          </span>
        }
        description={t('Step 1 · Launch')}
        padded={false}
      >
        <div className="space-y-4 p-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="block min-w-0 space-y-1.5">
              <span className="block text-[13px] font-medium text-ink">{t('Target Misconception')}</span>
              <SelectField
                className="w-full"
                value={selectedId}
                onChange={(e) => {
                  setSelectedId(e.target.value);
                  const found = availableMisconceptions.find(
                    (m) => m.misconceptionId === e.target.value
                  );
                  if (found) setTeachingNote(found.recommendedIntervention);
                  setDraftQuestion(null);
                }}
              >
                {availableMisconceptions.map((m) => (
                  <option key={m.misconceptionId} value={m.misconceptionId}>
                    {m.title}
                    {m.studentsAssessed > 0
                      ? ` (${m.studentsWithSupportingEvidence}/${m.studentsAssessed})`
                      : ''}
                  </option>
                ))}
              </SelectField>
            </label>

            <label className="block min-w-0 space-y-1.5">
              <span className="block text-[13px] font-medium text-ink">{t('Classroom Teaching Intervention Note')}</span>
              <Input
                value={teachingNote}
                onChange={(e) => setTeachingNote(e.target.value)}
                placeholder={t('Briefly describe the visual model, example, or discussion you will run...')}
              />
            </label>
          </div>

          {currentMisconception && currentMisconception.studentsAssessed > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
              <span className="font-mono text-accent-text">{currentMisconception.misconceptionId}</span>
              <Badge size="sm" tone="gap" className="tabular-nums">
                {t('{n} of {total} assessed students', {
                  n: currentMisconception.studentsWithSupportingEvidence,
                  total: currentMisconception.studentsAssessed,
                })}
              </Badge>
            </div>
          )}

          {error && (
            <Callout tone="gap" icon={<AlertCircle />}>
              {error}
            </Callout>
          )}
          {success && (
            <Callout tone="attained" icon={<CheckCircle2 />}>
              {success}
            </Callout>
          )}
        </div>

        <div className="flex flex-col gap-3 border-t border-line bg-subtle/40 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <p className="m-0 max-w-xl text-xs leading-5 text-muted">
            {t('Gemini drafts a fresh parallel question (never duplicating earlier items) so you can review, approve, and publish it to verify conceptual shift.')}
          </p>
          <Button
            variant="primary"
            className="no-print"
            disabled={busy !== null || !currentMisconception}
            onClick={() => void handleGenerateVerification()}
          >
            <Sparkles className="size-4" aria-hidden />
            <span>
              {busy === 'generate'
                ? t('Drafting Verification Question...')
                : t('Generate Verification Question with Gemini')}
            </span>
          </Button>
        </div>

        {/* Review Draft Verification Question */}
        {draftQuestion && (
          <div className="border-t border-line p-5">
            <article className="overflow-hidden rounded-card border border-accent/25 bg-surface">
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-accent-soft/50 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="size-3.5 text-accent-text" aria-hidden />
                  <span className="text-[13px] font-semibold text-ink">{t('Verification Draft')}</span>
                  <Badge size="sm" tone="partial">{t('Teacher Review Required')}</Badge>
                </div>
                <span className="font-mono text-xs text-faint">{currentMisconception?.misconceptionId}</span>
              </header>

              <div className="space-y-4 p-4">
                <label className="block space-y-1.5">
                  <span className="block text-[13px] font-medium text-ink">{t('Verification Prompt (editable)')}</span>
                  <Textarea
                    rows={2}
                    value={draftQuestion.text}
                    onChange={(e) =>
                      setDraftQuestion((prev) => (prev ? { ...prev, text: e.target.value } : null))
                    }
                  />
                </label>

                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {draftQuestion.options.map((opt, idx) => (
                    <div
                      key={opt.id}
                      className={cn(
                        'rounded-control border p-3 text-[13px]',
                        opt.isCorrect ? 'border-attained/30 bg-attained-soft/60' : 'border-line bg-subtle/40',
                      )}
                    >
                      <p className="m-0 font-medium text-ink">
                        <span className="font-mono text-faint">{String.fromCharCode(65 + idx)}.</span> <MathText text={opt.text} />
                        {opt.isCorrect && <span className="ml-1 text-attained">· {t('Correct')}</span>}
                      </p>
                      {opt.reasoningPathway && (
                        <p className="m-0 mt-1 text-xs leading-5 text-muted">{opt.reasoningPathway}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <footer className="no-print flex flex-wrap items-center justify-end gap-2 border-t border-line bg-subtle/40 px-4 py-3">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => void handleRegisterIntervention(false)}
                >
                  <span>{t('Approve & Queue in Session')}</span>
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => void handleRegisterIntervention(true)}
                >
                  <Play className="size-3.5" aria-hidden />
                  <span>{t('Approve & Publish Verification Live')}</span>
                </Button>
              </footer>
            </article>
          </div>
        )}
      </SectionCard>

      {/* Step 2: Matched-Cohort Before & After Comparison */}
      <SectionCard
        title={t('Before-and-After Matched Cohort Comparison')}
        description={t('Step 2 · Verify — compares only students who answered both baseline and post-intervention verification items so changes in attendance never distort accuracy trends.')}
      >
        {comparisons.length === 0 ? (
          <EmptyState
            icon={<GitCompareArrows />}
            title={t('No completed before-and-after interventions in this dataset yet.')}
            action={
              analyticsMode === 'live' ? (
                <Button variant="outline" size="sm" onClick={() => onChangeMode('synthetic_demo')}>
                  <span>{t('Preview Matched-Cohort Comparison in Synthetic Demo')}</span>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-5">
            {comparisons.map((comp) => {
              const chartData = [
                {
                  stage: t('Matched Cohort'),
                  Before: comp.matchedBeforePercent ?? 0,
                  After: comp.matchedAfterPercent ?? 0,
                },
              ];
              const pp = comp.percentagePointChange;
              return (
                <div key={comp.interventionId} className="print-break-inside-avoid space-y-5 rounded-card border border-line p-5">
                  <div className="space-y-1">
                    <span className="font-mono text-xs font-semibold text-accent-text">{comp.misconceptionId}</span>
                    <h4 className="m-0 text-[15px] font-semibold text-ink">{comp.misconceptionTitle}</h4>
                    <p className="m-0 text-xs leading-5 text-muted">
                      <strong className="font-semibold text-ink">{t('Teaching note')}:</strong> {comp.teachingNote}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <StatCard
                      label={t('Matched Cohort')}
                      value={comp.matchedStudentCount}
                      unit={t('students')}
                      icon={<Users />}
                      tone="neutral"
                    />
                    <StatCard
                      label={t('Before → After')}
                      value={`${comp.matchedBeforePercent ?? '—'}% → ${comp.matchedAfterPercent ?? '—'}%`}
                      icon={<TrendingUp />}
                      tone="attained"
                      trend={
                        pp !== null
                          ? { value: `${pp >= 0 ? '+' : ''}${pp} pp`, direction: pp > 0 ? 'up' : pp < 0 ? 'down' : 'flat' }
                          : undefined
                      }
                    />
                    <StatCard
                      label={t('Participation Delta')}
                      value={`${comp.beforeTotalAnswered} → ${comp.afterTotalAnswered}`}
                      icon={<Activity />}
                      tone="neutral"
                      hint={`(${comp.participationDelta >= 0 ? '+' : ''}${comp.participationDelta})`}
                    />
                  </div>

                  <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
                    <div className="h-56 lg:col-span-5">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} vertical={false} />
                          <XAxis dataKey="stage" tick={{ fontSize: 12, fill: chart.axis }} stroke={chart.grid} />
                          <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: chart.axis }} stroke={chart.grid} />
                          <Tooltip contentStyle={tooltipStyle(chart)} cursor={{ fill: chart.grid, opacity: 0.4 }} formatter={(val) => [`${val ?? 0}%`, '']} />
                          <Legend wrapperStyle={{ fontSize: 12, color: chart.axis }} />
                          <Bar dataKey="Before" name={t('Baseline Accuracy')} fill={chart.series[0]} radius={[6, 6, 0, 0]} maxBarSize={54} />
                          <Bar dataKey="After" name={t('Verification Accuracy')} fill={chart.series[1]} radius={[6, 6, 0, 0]} maxBarSize={54} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    <DataFrame label={t('Matched students')} className="max-h-64 lg:col-span-7">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead className="sticky top-0 bg-surface">
                          <tr className="border-b border-line text-muted">
                            <th scope="col" className="px-3 py-2 font-semibold">{t('Matched Student')}</th>
                            <th scope="col" className="px-3 py-2 font-semibold">{t('Baseline')}</th>
                            <th scope="col" className="px-3 py-2 font-semibold">{t('Verification')}</th>
                            <th scope="col" className="px-3 py-2 font-semibold">{t('Status')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {comp.studentDeltas.map((row) => (
                            <tr key={row.participantId} className="hover:bg-hover">
                              <td className="px-3 py-2 font-medium whitespace-nowrap text-ink">{row.displayName}</td>
                              <td className={cn('px-3 py-2', row.beforeCorrect ? 'text-attained' : 'text-gap')}>
                                {row.beforeCorrect ? t('Accurate') : t('Incorrect')}
                              </td>
                              <td className={cn('px-3 py-2', row.afterCorrect ? 'text-attained' : 'text-gap')}>
                                {row.afterCorrect ? t('Accurate') : t('Incorrect')}
                              </td>
                              <td className="px-3 py-2">
                                {row.improved ? (
                                  <Badge size="sm" tone="attained">{t('Improvement observed')}</Badge>
                                ) : row.beforeCorrect && row.afterCorrect ? (
                                  <Badge size="sm" tone="neutral">{t('Maintained accuracy')}</Badge>
                                ) : !row.afterCorrect ? (
                                  <Badge size="sm" tone="partial">{t('Follow-up needed')}</Badge>
                                ) : (
                                  <Badge size="sm" tone="neutral">{t('Changed')}</Badge>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </DataFrame>
                  </div>

                  <Callout tone="neutral" icon={<Info />} title={t('Methodological note')}>
                    {t('Observed improvement on a verification question indicates stronger immediate performance after instruction, but does not by itself prove causal permanence without spaced follow-up.')}
                  </Callout>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>
    </div>
  );
};
