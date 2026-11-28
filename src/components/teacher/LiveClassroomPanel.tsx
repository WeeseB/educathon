import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  ExternalLink,
  Play,
  Plus,
  Presentation,
  RefreshCw,
  Square,
  StopCircle,
  Trash2,
  Users,
} from 'lucide-react';
import { MathText } from '../MathText';
import type {
  ClassroomParticipant,
  ClassroomSession,
  DiagnosticQuestion,
  PublicSessionState,
  SessionState,
} from '../../types/domain';

interface LiveClassroomPanelProps {
  session: ClassroomSession;
  publicState: PublicSessionState | null;
  questions: DiagnosticQuestion[];
  participants: ClassroomParticipant[];
  onTransition: (targetState: SessionState, questionId?: string) => Promise<void>;
  onReorderOrDelete: (action: 'delete' | 'reorder', payload: { questionId?: string; orderedIds?: string[] }) => Promise<void>;
  onToggleApproveQuestion: (question: DiagnosticQuestion) => Promise<void>;
  onRefresh: () => Promise<void>;
  onNavigateTab: (tab: string) => void;
  busyAction: string | null;
}

const STATE_LABELS: Record<SessionState, string> = {
  CREATED: 'Draft (Not Open)',
  LOBBY: 'Lobby Open · Accepting Students',
  QUESTION_ACTIVE: 'Question Live · Collecting Answers',
  QUESTION_CLOSED: 'Question Closed · Ready to Release',
  RESULTS: 'Results Released · Class Discussion',
  COMPLETED: 'Assessment Completed',
};

export const LiveClassroomPanel: React.FC<LiveClassroomPanelProps> = ({
  session,
  publicState,
  questions,
  participants,
  onTransition,
  onReorderOrDelete,
  onToggleApproveQuestion,
  onRefresh,
  onNavigateTab,
  busyAction,
}) => {
  const [copied, setCopied] = useState(false);

  const joinUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/join/${session.code}`
      : `/join/${session.code}`;

  const activeIdx = questions.findIndex((q) => q.id === session.activeQuestionId);
  const nextApprovedQuestion =
    questions.find((q, idx) => idx > activeIdx && q.approved) ??
    questions.find((q) => q.approved && q.id !== session.activeQuestionId);
  const firstApprovedQuestion = questions.find((q) => q.approved);
  const activeQuestion = questions.find((q) => q.id === session.activeQuestionId) ?? null;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const moveQuestion = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= questions.length) return;
    const ordered = [...questions];
    const [moved] = ordered.splice(index, 1);
    ordered.splice(target, 0, moved);
    await onReorderOrDelete('reorder', { orderedIds: ordered.map((q) => q.id) });
  };

  const responseCount = publicState?.activeResponseCount ?? 0;

  return (
    <div className="space-y-6">
      {/* Top Control Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span className="uppercase tracking-wider text-indigo-700 dark:text-indigo-400 font-semibold">
                {STATE_LABELS[session.state]}
              </span>
              <span>·</span>
              <span>{session.subject}</span>
              <span>·</span>
              <span>{session.topic}</span>
              <span>·</span>
              <span>{session.educationalLevel}</span>
              {session.isDemo && (
                <>
                  <span>·</span>
                  <span className="text-amber-700 dark:text-amber-400 font-semibold">
                    Interactive Demo Session
                  </span>
                </>
              )}
            </div>
            <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-slate-50 tracking-tight">
              {session.title}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {participants.length} joined participant{participants.length === 1 ? '' : 's'} ·{' '}
              {questions.length} diagnostic question{questions.length === 1 ? '' : 's'} queued ·{' '}
              {session.confidenceEnabled ? 'Confidence check enabled' : 'Confidence check off'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Sync</span>
            </button>

            <Link
              to={`/present/${session.id}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors"
            >
              <Presentation className="w-4 h-4 text-indigo-700 dark:text-indigo-400" />
              <span>Presentation Mode</span>
            </Link>
          </div>
        </div>

        {/* Classroom State Machine Controls */}
        <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
          {session.state === 'CREATED' && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void onTransition('LOBBY')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors disabled:opacity-50"
            >
              <Play className="w-4 h-4" />
              <span>Open Classroom Lobby</span>
            </button>
          )}

          {(session.state === 'LOBBY' || session.state === 'CREATED') && (
            <button
              type="button"
              disabled={busyAction !== null || !firstApprovedQuestion}
              onClick={() =>
                firstApprovedQuestion &&
                void onTransition('QUESTION_ACTIVE', firstApprovedQuestion.id)
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-50"
            >
              <Play className="w-4 h-4" />
              <span>Publish First Question</span>
            </button>
          )}

          {session.state === 'QUESTION_ACTIVE' && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void onTransition('QUESTION_CLOSED')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-lg transition-colors disabled:opacity-50"
            >
              <Square className="w-4 h-4" />
              <span>Close Submissions</span>
            </button>
          )}

          {session.state === 'QUESTION_CLOSED' && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void onTransition('RESULTS')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors disabled:opacity-50"
            >
              <Eye className="w-4 h-4" />
              <span>Release Class Results</span>
            </button>
          )}

          {(session.state === 'RESULTS' || session.state === 'QUESTION_CLOSED') &&
            nextApprovedQuestion && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void onTransition('QUESTION_ACTIVE', nextApprovedQuestion.id)}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-50"
              >
                <Play className="w-4 h-4" />
                <span>Publish Next Question</span>
              </button>
            )}

          {session.state !== 'COMPLETED' && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void onTransition('COMPLETED')}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors disabled:opacity-50"
            >
              <StopCircle className="w-4 h-4" />
              <span>End Assessment</span>
            </button>
          )}

          {session.state === 'COMPLETED' && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void onTransition('LOBBY')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors disabled:opacity-50"
            >
              <Play className="w-4 h-4" />
              <span>Reopen Lobby</span>
            </button>
          )}
        </div>
      </div>

      {/* Main 2-Column Live Grid: Join Info + Active Question / Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: QR Join & Participants */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Student Join Access
            </h3>
            <div className="mt-4 flex flex-col items-center text-center">
              <div className="p-3 bg-white rounded-xl border border-slate-200">
                <QRCodeSVG value={joinUrl} size={156} level="M" includeMargin={false} />
              </div>
              <p className="mt-4 text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Classroom Code
              </p>
              <p className="mt-1 font-mono text-3xl font-bold tracking-[0.2em] text-indigo-700 dark:text-indigo-400 tabular-nums">
                {session.code}
              </p>
              <div className="mt-4 w-full flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Join Link Copied' : 'Copy Join Link'}</span>
                </button>
                <Link
                  to={`/join/${session.code}`}
                  className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 rounded-lg transition-colors"
                >
                  <span>Test Join</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Joined Participants
              </h3>
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums flex items-center gap-1.5">
                <Users className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                {participants.length}
              </span>
            </div>

            {participants.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                No live students have joined yet. Share the QR code or enter code{' '}
                <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                  {session.code}
                </span>{' '}
                on any phone or laptop — no student login required.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
                {participants.map((p) => (
                  <li key={p.id} className="py-2 flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {p.displayName}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {new Date(p.joinedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Right Column: Active Question Monitor & Question Queue */}
        <div className="lg:col-span-8 space-y-6">
          {/* Live Active Question Status */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Active Question Monitor
              </h3>
              {activeQuestion && (
                <span className="text-sm font-semibold text-indigo-700 dark:text-indigo-400 tabular-nums">
                  {responseCount} / {participants.length} responses received
                </span>
              )}
            </div>

            {activeQuestion ? (
              <div className="mt-4 space-y-4">
                <div className="text-lg font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                  <MathText text={activeQuestion.text} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeQuestion.options.map((opt, idx) => {
                    const count = publicState?.releasedSummary?.optionCounts[opt.id];
                    const total = publicState?.releasedSummary?.totalResponses ?? 0;
                    const pct =
                      typeof count === 'number' && total > 0 ? Math.round((count / total) * 100) : null;
                    return (
                      <div
                        key={opt.id}
                        className={`p-3 rounded-lg border text-sm ${
                          opt.isCorrect
                            ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2">
                            <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                              {String.fromCharCode(65 + idx)}.
                            </span>
                            <span className="text-slate-900 dark:text-slate-100 font-medium">
                              <MathText text={opt.text} />
                            </span>
                          </div>
                          {pct !== null && (
                            <span className="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200 shrink-0">
                              {count} ({pct}%)
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                          {opt.isCorrect
                            ? 'Correct answer'
                            : opt.misconceptionId
                              ? `Diagnostic tag: ${opt.misconceptionId}`
                              : 'Non-diagnostic distractor'}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                No question is currently active. Click <strong>Publish</strong> on any approved
                question in the queue below to send it to all connected student devices in real time.
              </p>
            )}
          </div>

          {/* Ordered Question Queue */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-50">
                  Diagnostic Question Queue
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Only teacher-approved questions can be published live to students.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigateTab('create')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 rounded-lg transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Question</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('bank')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
                >
                  <span>Add from Bank</span>
                </button>
              </div>
            </div>

            {questions.length === 0 ? (
              <div className="mt-6 py-8 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-lg">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  This session does not have any diagnostic questions yet.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateTab('create')}
                  className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Your First Diagnostic Question</span>
                </button>
              </div>
            ) : (
              <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
                {questions.map((q, idx) => {
                  const isCurrent = session.activeQuestionId === q.id;
                  return (
                    <div
                      key={q.id}
                      className="py-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4"
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                            Q{idx + 1}
                          </span>
                          <span>·</span>
                          <span>{q.difficulty}</span>
                          <span>·</span>
                          <span>{q.sourceType.replace('_', ' ')}</span>
                          {q.isVerification && (
                            <>
                              <span>·</span>
                              <span className="text-teal-700 dark:text-teal-400 font-semibold">
                                Verification Check
                              </span>
                            </>
                          )}
                          {isCurrent && (
                            <>
                              <span>·</span>
                              <span className="text-indigo-700 dark:text-indigo-400 font-semibold">
                                Active on Student Devices
                              </span>
                            </>
                          )}
                        </div>
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          <MathText text={q.text} />
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Objective: {q.learningObjective}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void onToggleApproveQuestion(q)}
                          disabled={busyAction !== null}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                            q.approved
                              ? 'border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/40'
                              : 'border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{q.approved ? 'Approved' : 'Approve Draft'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={!q.approved || busyAction !== null}
                          onClick={() => void onTransition('QUESTION_ACTIVE', q.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors disabled:opacity-40"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>{isCurrent && session.state === 'QUESTION_ACTIVE' ? 'Republish' : 'Publish'}</span>
                        </button>

                        <button
                          type="button"
                          aria-label={`Move question ${idx + 1} up`}
                          disabled={idx === 0 || busyAction !== null}
                          onClick={() => void moveQuestion(idx, -1)}
                          className="p-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 disabled:opacity-30 rounded"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move question ${idx + 1} down`}
                          disabled={idx === questions.length - 1 || busyAction !== null}
                          onClick={() => void moveQuestion(idx, 1)}
                          className="p-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 disabled:opacity-30 rounded"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove question ${idx + 1}`}
                          disabled={isCurrent && session.state === 'QUESTION_ACTIVE'}
                          onClick={() =>
                            void onReorderOrDelete('delete', { questionId: q.id })
                          }
                          className="p-1.5 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-30 rounded"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
