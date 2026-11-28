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
  ChevronDown,
  ChevronUp,
  Info,
  Search,
  Sparkles,
  Target,
  UserCheck,
} from 'lucide-react';
import { EVIDENCE_STATE_META, EvidenceStateLabel } from '../EvidenceBadge';
import { MathText } from '../MathText';
import type {
  AiLearningInsight,
  ClassMisconceptionSummary,
  ClassroomAnalyticsReport,
  ClassroomSession,
} from '../../types/domain';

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

  // Explicit dataset selector banner (never silently mix live & synthetic data)
  const datasetHeader = (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-xl font-display font-bold text-slate-900 dark:text-slate-50">
            {view === 'analytics' ? 'Classroom Learning Analytics' : 'Private Student Insights'}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {view === 'analytics'
              ? 'Evidence-graded diagnostic overview for '
              : 'Private individual misconception provenance for '}
            <span className="font-medium text-slate-800 dark:text-slate-200">{session.title}</span>
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-1 bg-slate-50 dark:bg-slate-800 shrink-0">
          <button
            type="button"
            onClick={() => {
              setAiInsight(null);
              onChangeMode('live');
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              analyticsMode === 'live'
                ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Live Data
          </button>
          <button
            type="button"
            onClick={() => {
              setAiInsight(null);
              onChangeMode('synthetic_demo');
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              analyticsMode === 'synthetic_demo'
                ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Synthetic Demo (16)
          </button>
        </div>
      </div>

      {analyticsMode === 'synthetic_demo' && (
        <div className="mt-4 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
          <span>
            <strong>Synthetic Demonstration Dataset Active:</strong> Showing 16 simulated classroom
            participants across baseline questions and a post-intervention verification check.
            Synthetic data is strictly isolated and never merged with live student responses.
          </span>
        </div>
      )}
    </div>
  );

  if (!report) {
    return (
      <div className="space-y-6">
        {datasetHeader}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          Loading classroom analytics...
        </div>
      </div>
    );
  }

  // Empty live data state with helpful guidance
  if (report.totalResponses === 0) {
    return (
      <div className="space-y-6">
        {datasetHeader}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <h3 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
            No live responses recorded yet
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto leading-relaxed">
            ConceptLens never invents classroom accuracy or misconception metrics when live student
            answers have not been collected. Publish a question in Live Classroom, or switch to the
            clearly labelled <strong>Synthetic Demo Dataset</strong> above to preview the diagnostic
            heatmap, provenance cards, and intervention analytics.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => onChangeMode('synthetic_demo')}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-lg transition-colors"
            >
              <span>Inspect Synthetic Demo Dataset</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 1: CLASSROOM LEARNING ANALYTICS
  // =========================================================================
  if (view === 'analytics') {
    const topicChartData = report.topicAccuracy.map((t) => ({
      name:
        t.learningObjective.length > 34
          ? `${t.learningObjective.slice(0, 34)}…`
          : t.learningObjective,
      fullObjective: t.learningObjective,
      accuracy: t.accuracyPercent,
      answered: t.answered,
      correct: t.correct,
    }));

    return (
      <div className="space-y-6">
        {datasetHeader}

        {/* KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Participants
            </p>
            <p className="mt-2 text-3xl font-display font-bold text-slate-900 dark:text-slate-50 tabular-nums">
              {report.totalParticipants}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {report.participationRatePercent}% item completion rate
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Overall Accuracy
            </p>
            <p className="mt-2 text-3xl font-display font-bold text-indigo-700 dark:text-indigo-400 tabular-nums">
              {report.overallAccuracyPercent !== null ? `${report.overallAccuracyPercent}%` : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Across {report.totalResponses} submitted responses
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Questions Assessed
            </p>
            <p className="mt-2 text-3xl font-display font-bold text-slate-900 dark:text-slate-50 tabular-nums">
              {report.totalQuestions}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {report.learningObjectivesAssessed.length} learning objective
              {report.learningObjectivesAssessed.length === 1 ? '' : 's'}
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Misconceptions Detected
            </p>
            <p className="mt-2 text-3xl font-display font-bold text-violet-700 dark:text-violet-400 tabular-nums">
              {report.misconceptionSummaries.filter((m) => m.studentsWithSupportingEvidence > 0).length}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Deterministic evidence-graded signals
            </p>
          </div>
        </div>

        {/* Class Misconception Summary + Action Triggers */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-50">
              Class Misconception Summary
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Every count uses explicit assessed-student denominators. Click Investigate or Verify to
              launch a targeted closed-loop intervention.
            </p>
          </div>

          {report.misconceptionSummaries.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No diagnostic misconceptions were triggered across the answered items.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {report.misconceptionSummaries.map((m) => (
                <div
                  key={m.misconceptionId}
                  className="py-4 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono text-indigo-700 dark:text-indigo-400 font-semibold">
                        {m.misconceptionId}
                      </span>
                      <span>·</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                        {m.studentsWithSupportingEvidence} of {m.studentsAssessed} assessed students
                      </span>
                      {m.highConfidenceErrorCount > 0 && (
                        <>
                          <span>·</span>
                          <span className="text-amber-700 dark:text-amber-400 font-medium tabular-nums">
                            {m.highConfidenceErrorCount} high-confidence error
                            {m.highConfidenceErrorCount === 1 ? '' : 's'}
                          </span>
                        </>
                      )}
                    </div>

                    <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {m.title}
                    </h4>
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {m.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                      <span>Repeated indication: {m.studentsWithRepeatedIndication}</span>
                      <span>Preliminary: {m.studentsWithPreliminaryIndication}</span>
                      <span>Mixed evidence: {m.studentsWithMixedEvidence}</span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                        Improvement observed: {m.studentsWithImprovementObserved}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onStartIntervention(m)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors"
                    >
                      <Target className="w-3.5 h-3.5" />
                      <span>Investigate &amp; Verify Understanding</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Accessible Dual-Coded Misconception Heatmap (Misconceptions x Students) */}
        {report.misconceptionSummaries.length > 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-50">
                  Misconception Evidence Matrix (Teacher Private View)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Every cell encodes evidence state with both color and text. Click any student row
                  to inspect exact answer provenance.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <EvidenceStateLabel state="repeated_indication" compact />
                <EvidenceStateLabel state="preliminary_indication" compact />
                <EvidenceStateLabel state="mixed_evidence" compact />
                <EvidenceStateLabel state="improvement_observed" compact />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-4 font-semibold">Student</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Accuracy</th>
                    {report.misconceptionSummaries.map((m) => (
                      <th key={m.misconceptionId} className="py-2.5 px-3 font-semibold min-w-[150px]">
                        <span className="block truncate max-w-[180px]" title={m.title}>
                          {m.title}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {report.studentAnalytics.map((student) => (
                    <tr
                      key={student.participantId}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 pr-4">
                        <button
                          type="button"
                          onClick={() => onJumpToStudent(student.participantId)}
                          className="font-medium text-indigo-700 dark:text-indigo-400 hover:underline text-left"
                        >
                          {student.displayName}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {student.accuracyPercent !== null ? `${student.accuracyPercent}%` : '—'}
                      </td>
                      {report.misconceptionSummaries.map((m) => {
                        const ev = student.misconceptions.find(
                          (item) => item.misconceptionId === m.misconceptionId
                        );
                        const state = ev?.evidenceState ?? 'insufficient_evidence';
                        const meta = EVIDENCE_STATE_META[state];
                        return (
                          <td key={m.misconceptionId} className="py-2 px-2">
                            <button
                              type="button"
                              onClick={() => onJumpToStudent(student.participantId)}
                              title={`${student.displayName} — ${m.title}: ${meta.label}`}
                              className={`w-full px-2.5 py-1.5 rounded border text-left font-medium transition-opacity hover:opacity-90 ${meta.cellBgClass}`}
                            >
                              {meta.shortLabel}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Topic Accuracy Chart + Question Distributions */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-50">
              Accuracy by Learning Objective
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Percentage of accurate responses grouped by curriculum objective.
            </p>
            <div className="mt-5 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topicChartData} layout="vertical" margin={{ left: 12, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="name" width={135} tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(value) => [`${value ?? 0}%`, 'Accuracy']}
                    labelFormatter={(_label, payload) =>
                      payload?.[0]?.payload?.fullObjective ?? ''
                    }
                  />
                  <Bar dataKey="accuracy" radius={[0, 6, 6, 0]} maxBarSize={28}>
                    {topicChartData.map((entry, idx) => (
                      <Cell
                        key={idx}
                        fill={entry.accuracy >= 75 ? '#0D9488' : entry.accuracy >= 50 ? '#4338CA' : '#D97706'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-50">
              Per-Question Option Distribution
            </h3>
            <div className="space-y-5 max-h-[360px] overflow-y-auto pr-1">
              {report.questionAnalytics.map((qa, qIdx) => (
                <div
                  key={qa.question.id}
                  className="pb-4 border-b last:border-b-0 border-slate-200 dark:border-slate-800 space-y-2.5"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400 mr-2">
                        Q{qIdx + 1}
                      </span>
                      <MathText text={qa.question.text} />
                    </div>
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
                      {qa.accuracyPercent !== null ? `${qa.accuracyPercent}% accurate` : 'No responses'} ·{' '}
                      {qa.totalResponses}/{report.totalParticipants} answered
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {qa.optionBreakdown.map((item, oIdx) => (
                      <div key={item.option.id} className="space-y-1">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="text-slate-700 dark:text-slate-300 truncate">
                            {String.fromCharCode(65 + oIdx)}. <MathText text={item.option.text} />
                            {item.option.isCorrect && (
                              <span className="ml-1.5 text-emerald-700 dark:text-emerald-400 font-semibold">
                                (Correct)
                              </span>
                            )}
                            {item.option.misconceptionId && (
                              <span className="ml-1.5 font-mono text-[11px] text-violet-700 dark:text-violet-400">
                                [{item.option.misconceptionId}]
                              </span>
                            )}
                          </span>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
                            {item.count} ({item.percentage}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              item.option.isCorrect
                                ? 'bg-emerald-600'
                                : item.option.diagnosticStatus === 'diagnostic'
                                  ? 'bg-violet-600'
                                  : 'bg-slate-400'
                            }`}
                            style={{ width: `${item.percentage}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Anonymized AI Learning Insights */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-50">
                AI-Assisted Instructional Summary (Anonymized Aggregate Only)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Sends strictly anonymized class misconception counts to Gemini — zero student names
                or personal identifiers leave ConceptLens.
              </p>
            </div>
            <button
              type="button"
              disabled={aiLoading}
              onClick={() => void handleRequestAiInsights()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors disabled:opacity-50 shrink-0"
            >
              <Sparkles className="w-4 h-4" />
              <span>{aiLoading ? 'Synthesizing Insights...' : 'Generate Anonymized AI Insights'}</span>
            </button>
          </div>

          {aiError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{aiError}</span>
            </div>
          )}

          {aiInsight && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-slate-200 dark:border-slate-800 text-sm">
              <div className="space-y-3">
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                    Observation
                  </h4>
                  <p className="mt-1 text-slate-800 dark:text-slate-200 leading-relaxed">
                    {aiInsight.observation}
                  </p>
                </div>
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Supporting Evidence
                  </h4>
                  <ul className="mt-1 list-disc list-inside space-y-1 text-slate-700 dark:text-slate-300">
                    {aiInsight.supportingEvidence.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Possible Interpretation (Non-Diagnostic Hypothesis)
                  </h4>
                  <p className="mt-1 text-slate-700 dark:text-slate-300 leading-relaxed">
                    {aiInsight.possibleInterpretation}
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                    Recommended Classroom Intervention
                  </h4>
                  <p className="mt-1 text-slate-800 dark:text-slate-200 leading-relaxed">
                    {aiInsight.recommendedIntervention}
                  </p>
                </div>
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Verification Strategy
                  </h4>
                  <p className="mt-1 text-slate-700 dark:text-slate-300 leading-relaxed">
                    {aiInsight.verificationStrategy}
                  </p>
                </div>
                {aiInsight.suggestedExercises.length > 0 && (
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Targeted Practice Prompts
                    </h4>
                    <ul className="mt-1 list-disc list-inside space-y-1 text-slate-700 dark:text-slate-300">
                      {aiInsight.suggestedExercises.map((ex, idx) => (
                        <li key={idx}>{ex}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: PRIVATE STUDENT INSIGHTS & PROVENANCE
  // =========================================================================
  return (
    <div className="space-y-6">
      {datasetHeader}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Student List Selector */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              placeholder="Filter participants..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
            {filteredStudents.map((s) => {
              const isSelected = activeStudent?.participantId === s.participantId;
              const topFlag = s.misconceptions.find(
                (m) =>
                  m.evidenceState === 'repeated_indication' ||
                  m.evidenceState === 'preliminary_indication' ||
                  m.evidenceState === 'improvement_observed'
              );
              return (
                <button
                  key={s.participantId}
                  type="button"
                  onClick={() => onSelectStudent(s.participantId)}
                  className={`w-full py-3 px-3 text-left rounded-lg transition-colors flex items-center justify-between gap-2 ${
                    isSelected
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-100'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{s.displayName}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {s.correctCount}/{s.answeredCount} accurate · {s.unansweredCount} unanswered
                    </p>
                  </div>
                  {topFlag && <EvidenceStateLabel state={topFlag.evidenceState} compact />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Student Provenance Detail */}
        <div className="lg:col-span-8 space-y-6">
          {activeStudent ? (
            <>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <UserCheck className="w-5 h-5 text-indigo-700 dark:text-indigo-400" />
                    <div>
                      <h3 className="text-lg font-display font-bold text-slate-900 dark:text-slate-50">
                        {activeStudent.displayName}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Private educator view · Never projected or shown to other students
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-2xl font-display font-bold text-indigo-700 dark:text-indigo-400 tabular-nums">
                      {activeStudent.accuracyPercent !== null
                        ? `${activeStudent.accuracyPercent}%`
                        : '—'}
                    </span>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {activeStudent.correctCount} correct · {activeStudent.incorrectCount}{' '}
                      incorrect · {activeStudent.unansweredCount} unanswered
                    </p>
                  </div>
                </div>

                {/* Confidence Quadrant Breakdown */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div className="p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900">
                    <p className="text-emerald-800 dark:text-emerald-300 font-medium">
                      Correct · High Confidence
                    </p>
                    <p className="mt-1 text-xl font-bold text-emerald-900 dark:text-emerald-200 tabular-nums">
                      {activeStudent.confidenceBreakdown.correctHigh}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                    <p className="text-slate-600 dark:text-slate-300 font-medium">
                      Correct · Uncertain
                    </p>
                    <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {activeStudent.confidenceBreakdown.correctLow}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900">
                    <p className="text-amber-800 dark:text-amber-300 font-medium">
                      Incorrect · High Confidence
                    </p>
                    <p className="mt-1 text-xl font-bold text-amber-900 dark:text-amber-200 tabular-nums">
                      {activeStudent.confidenceBreakdown.incorrectHigh}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                    <p className="text-slate-600 dark:text-slate-300 font-medium">
                      Incorrect · Uncertain
                    </p>
                    <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {activeStudent.confidenceBreakdown.incorrectLow}
                    </p>
                  </div>
                </div>
              </div>

              {/* Expandable Evidence Provenance Panels */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <div>
                  <h4 className="text-base font-display font-semibold text-slate-900 dark:text-slate-50">
                    Misconception Evidence &amp; Response Provenance
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Every signal is grounded in specific student answers — never opaque scores or
                    permanent labels.
                  </p>
                </div>

                {activeStudent.misconceptions.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    No misconception signals observed for this participant across answered items.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {activeStudent.misconceptions.map((ev) => {
                      const key = `${activeStudent.participantId}-${ev.misconceptionId}`;
                      const open = Boolean(expandedProvenance[key]);
                      return (
                        <div
                          key={ev.misconceptionId}
                          className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1">
                              <EvidenceStateLabel state={ev.evidenceState} />
                              <h5 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {ev.misconceptionTitle}
                              </h5>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                Supporting distinct items: {ev.supportingDistinctQuestions} ·
                                Accurate relevant items: {ev.correctRelevantQuestions}
                                {ev.verificationCorrectCount > 0 &&
                                  ` · Post-intervention verification accurate: ${ev.verificationCorrectCount}`}
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                setExpandedProvenance((prev) => ({ ...prev, [key]: !open }))
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-950/50"
                            >
                              {open ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                              <span>{open ? 'Hide Evidence' : `Inspect Provenance (${ev.provenance.length})`}</span>
                            </button>
                          </div>

                          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                            <strong className="text-slate-800 dark:text-slate-200">
                              Suggested next step:
                            </strong>{' '}
                            {ev.recommendedIntervention}
                          </p>

                          {open && (
                            <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                              {ev.provenance.map((p) => (
                                <div
                                  key={p.responseId}
                                  className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-xs space-y-1"
                                >
                                  <div className="font-medium text-slate-900 dark:text-slate-100">
                                    {p.isVerification ? '[Verification] ' : ''}
                                    <MathText text={p.questionText} />
                                  </div>
                                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600 dark:text-slate-300">
                                    <span>
                                      Selected:{' '}
                                      <strong
                                        className={
                                          p.isCorrect
                                            ? 'text-emerald-700 dark:text-emerald-400'
                                            : 'text-violet-700 dark:text-violet-400'
                                        }
                                      >
                                        <MathText text={p.selectedOptionText} />
                                      </strong>
                                    </span>
                                    <span>
                                      Correct answer: <MathText text={p.correctOptionText} />
                                    </span>
                                    {p.confidence && (
                                      <span>Confidence: {p.confidence.replace('_', ' ')}</span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
              Select a student to view private evidence provenance.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
