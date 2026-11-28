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
  AlertCircle,
  CheckCircle2,
  Info,
  Play,
  Sparkles,
  Target,
} from 'lucide-react';
import { BUILTIN_MISCONCEPTIONS } from '../../data/curatedQuestions';
import { MathText } from '../MathText';
import type {
  ClassMisconceptionSummary,
  ClassroomAnalyticsReport,
  ClassroomSession,
  DiagnosticQuestion,
} from '../../types/domain';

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

  return (
    <div className="space-y-6">
      {/* Header + Dataset Toggle */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h2 className="text-xl font-display font-bold text-slate-900 dark:text-slate-50">
              Closed-Loop Educational Interventions
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Address a surfaced misconception, generate a fresh verification question, and inspect
              matched-cohort before-and-after understanding.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-1 bg-slate-50 dark:bg-slate-800 shrink-0">
            <button
              type="button"
              onClick={() => onChangeMode('live')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                analyticsMode === 'live'
                  ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Live Session
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('synthetic_demo')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                analyticsMode === 'synthetic_demo'
                  ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Synthetic Demo Comparison
            </button>
          </div>
        </div>
      </div>

      {/* Step 1: Launch a New Targeted Intervention */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Target className="w-5 h-5 text-indigo-700 dark:text-indigo-400" />
          <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-50">
            Design &amp; Verify a Targeted Intervention
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
              Target Misconception
            </label>
            <select
              value={selectedId}
              onChange={(e) => {
                setSelectedId(e.target.value);
                const found = availableMisconceptions.find(
                  (m) => m.misconceptionId === e.target.value
                );
                if (found) setTeachingNote(found.recommendedIntervention);
                setDraftQuestion(null);
              }}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              {availableMisconceptions.map((m) => (
                <option key={m.misconceptionId} value={m.misconceptionId}>
                  {m.title}
                  {m.studentsAssessed > 0
                    ? ` (${m.studentsWithSupportingEvidence}/${m.studentsAssessed})`
                    : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
              Classroom Teaching Intervention Note
            </label>
            <input
              value={teachingNote}
              onChange={(e) => setTeachingNote(e.target.value)}
              placeholder="Briefly describe the visual model, example, or discussion you will run..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Gemini drafts a fresh parallel question (never duplicating earlier items) so you can
            review, approve, and publish it to verify conceptual shift.
          </p>
          <button
            type="button"
            disabled={busy !== null || !currentMisconception}
            onClick={() => void handleGenerateVerification()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {busy === 'generate'
                ? 'Drafting Verification Question...'
                : 'Generate Verification Question with Gemini'}
            </span>
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        {/* Review Draft Verification Question */}
        {draftQuestion && (
          <div className="p-5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                Verification Draft · Teacher Review Required
              </span>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {currentMisconception?.misconceptionId}
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Verification Prompt (editable)
              </label>
              <textarea
                rows={2}
                value={draftQuestion.text}
                onChange={(e) =>
                  setDraftQuestion((prev) => (prev ? { ...prev, text: e.target.value } : null))
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {draftQuestion.options.map((opt, idx) => (
                <div
                  key={opt.id}
                  className={`p-3 rounded-lg border text-xs ${
                    opt.isCorrect
                      ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                  }`}
                >
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {String.fromCharCode(65 + idx)}. <MathText text={opt.text} />
                    {opt.isCorrect ? ' (Correct)' : ''}
                  </p>
                  {opt.reasoningPathway && (
                    <p className="mt-1 text-slate-600 dark:text-slate-400">
                      {opt.reasoningPathway}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleRegisterIntervention(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg"
              >
                Approve &amp; Queue in Session
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleRegisterIntervention(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Approve &amp; Publish Verification Live</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Step 2: Matched-Cohort Before & After Comparison */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div>
          <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-50">
            Before-and-After Matched Cohort Comparison
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Compares only students who answered both baseline and post-intervention verification
            items so changes in attendance never distort accuracy trends.
          </p>
        </div>

        {comparisons.length === 0 ? (
          <div className="py-8 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-lg space-y-2">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No completed before-and-after interventions in this dataset yet.
            </p>
            {analyticsMode === 'live' && (
              <button
                type="button"
                onClick={() => onChangeMode('synthetic_demo')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-lg"
              >
                <span>Preview Matched-Cohort Comparison in Synthetic Demo</span>
              </button>
            )}
          </div>
        ) : (
          comparisons.map((comp) => {
            const chartData = [
              {
                stage: 'Matched Cohort',
                Before: comp.matchedBeforePercent ?? 0,
                After: comp.matchedAfterPercent ?? 0,
              },
            ];
            return (
              <div
                key={comp.interventionId}
                className="border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5"
              >
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                  <div>
                    <span className="font-mono text-xs text-indigo-700 dark:text-indigo-400 font-semibold">
                      {comp.misconceptionId}
                    </span>
                    <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {comp.misconceptionTitle}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                      <strong>Teaching note:</strong> {comp.teachingNote}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 shrink-0 text-right tabular-nums">
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Matched Cohort
                      </p>
                      <p className="text-lg font-bold text-slate-900 dark:text-slate-100">
                        {comp.matchedStudentCount} students
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Before → After
                      </p>
                      <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400">
                        {comp.matchedBeforePercent ?? '—'}% → {comp.matchedAfterPercent ?? '—'}%
                        {comp.percentagePointChange !== null && (
                          <span className="ml-1.5 text-sm">
                            ({comp.percentagePointChange >= 0 ? '+' : ''}
                            {comp.percentagePointChange} pp)
                          </span>
                        )}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Participation Delta
                      </p>
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                        {comp.beforeTotalAnswered} → {comp.afterTotalAnswered} (
                        {comp.participationDelta >= 0 ? '+' : ''}
                        {comp.participationDelta})
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
                  <div className="lg:col-span-5 h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="stage" tick={{ fontSize: 12 }} />
                        <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(val) => [`${val ?? 0}%`, '']} />
                        <Legend />
                        <Bar dataKey="Before" name="Baseline Accuracy" fill="#6366F1" radius={[6, 6, 0, 0]} maxBarSize={54} />
                        <Bar dataKey="After" name="Verification Accuracy" fill="#0D9488" radius={[6, 6, 0, 0]} maxBarSize={54} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="lg:col-span-7 overflow-x-auto max-h-56">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="py-2 pr-3 font-semibold">Matched Student</th>
                          <th className="py-2 px-3 font-semibold">Baseline</th>
                          <th className="py-2 px-3 font-semibold">Verification</th>
                          <th className="py-2 pl-3 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {comp.studentDeltas.map((row) => (
                          <tr key={row.participantId}>
                            <td className="py-1.5 pr-3 font-medium text-slate-800 dark:text-slate-200">
                              {row.displayName}
                            </td>
                            <td className="py-1.5 px-3 text-slate-600 dark:text-slate-300">
                              {row.beforeCorrect ? 'Accurate' : 'Incorrect'}
                            </td>
                            <td className="py-1.5 px-3 text-slate-600 dark:text-slate-300">
                              {row.afterCorrect ? 'Accurate' : 'Incorrect'}
                            </td>
                            <td className="py-1.5 pl-3 font-medium">
                              {row.improved ? (
                                <span className="text-emerald-700 dark:text-emerald-400">
                                  Improvement observed
                                </span>
                              ) : row.beforeCorrect && row.afterCorrect ? (
                                <span className="text-slate-500 dark:text-slate-400">
                                  Maintained accuracy
                                </span>
                              ) : !row.afterCorrect ? (
                                <span className="text-amber-700 dark:text-amber-400">
                                  Follow-up needed
                                </span>
                              ) : (
                                <span className="text-slate-500 dark:text-slate-400">Changed</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-400 flex items-start gap-2">
                  <Info className="w-4 h-4 shrink-0 mt-0.5 text-slate-500" />
                  <span>
                    Methodological note: Observed improvement on a verification question indicates
                    stronger immediate performance after instruction, but does not by itself prove
                    causal permanence without spaced follow-up.
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
