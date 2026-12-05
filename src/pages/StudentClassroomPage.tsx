import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Loader2,
  LogOut,
  RefreshCw,
  Send,
} from 'lucide-react';
import { MathText } from '../components/MathText';
import type {
  ClassroomParticipant,
  ConfidenceLevel,
  PublicSessionState,
} from '../types/domain';

interface StoredStudentSession {
  sessionId: string;
  code: string;
  participantId: string;
  displayName: string;
  studentToken: string;
  rejoinToken?: string;
  submittedQuestionKeys: string[];
}

const CONFIDENCE_OPTIONS: Array<{ value: ConfidenceLevel; label: string }> = [
  { value: 'not_sure', label: 'Not sure' },
  { value: 'somewhat_sure', label: 'Somewhat sure' },
  { value: 'very_sure', label: 'Very sure' },
];

export const StudentClassroomPage: React.FC = () => {
  const { sessionId } = useParams<{ sessionId: string }>();
  const location = useLocation();
  const navigate = useNavigate();

  const routeState = (location.state || {}) as {
    participant?: ClassroomParticipant;
    studentToken?: string;
    rejoinToken?: string;
    initialPublicState?: PublicSessionState;
    submittedQuestionKeys?: string[];
  };

  const [studentSession, setStudentSession] = useState<StoredStudentSession | null>(() => {
    if (sessionId && routeState.participant && routeState.studentToken) {
      const initial: StoredStudentSession = {
        sessionId,
        code: routeState.initialPublicState?.code ?? '',
        participantId: routeState.participant.id,
        displayName: routeState.participant.displayName,
        studentToken: routeState.studentToken,
        rejoinToken: routeState.rejoinToken,
        submittedQuestionKeys: routeState.submittedQuestionKeys ?? [],
      };
      try {
        sessionStorage.setItem(`conceptlens_student_${sessionId}`, JSON.stringify(initial));
      } catch {
        // ignore storage quota errors
      }
      return initial;
    }
    if (!sessionId) return null;
    try {
      const storageKey = `conceptlens_student_${sessionId}`;
      const raw = sessionStorage.getItem(storageKey) || localStorage.getItem(storageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as StoredStudentSession;
      sessionStorage.setItem(storageKey, raw);
      localStorage.removeItem(storageKey);
      return parsed;
    } catch {
      return null;
    }
  });

  const [publicState, setPublicState] = useState<PublicSessionState | null>(
    routeState.initialPublicState ?? null
  );
  const [loading, setLoading] = useState(!routeState.initialPublicState);
  const [connectionWarning, setConnectionWarning] = useState<string | null>(null);

  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [confidence, setConfidence] = useState<ConfidenceLevel | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedKeys, setSubmittedKeys] = useState<Set<string>>(
    () => new Set(studentSession?.submittedQuestionKeys ?? [])
  );
  const [lastSelectedByQuestion, setLastSelectedByQuestion] = useState<Record<string, string>>({});

  const questionShownAtRef = useRef<number>(Date.now());
  const prevQuestionKeyRef = useRef<string | null>(null);

  const fetchLatestState = useCallback(async () => {
    if (!sessionId) return;
    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/public`);
      if (!res.ok) {
        setConnectionWarning('This classroom session is no longer active.');
        return;
      }
      const data = (await res.json()) as { publicState: PublicSessionState };
      setPublicState(data.publicState);
      setConnectionWarning(null);
    } catch {
      setConnectionWarning('Reconnecting to classroom...');
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  // Re-verify membership seamlessly on page refresh
  useEffect(() => {
    if (!sessionId) return;
    if (!studentSession) {
      navigate('/join', { replace: true });
      return;
    }
    void fetchLatestState();

    // Real-time Server-Sent Events stream for instant question transitions across smartphones
    const es = new EventSource(`/api/sessions/${encodeURIComponent(sessionId)}/stream`);
    es.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data);
        const nextState = parsed?.state ?? parsed;
        if (nextState && nextState.sessionId) {
          setPublicState(nextState as PublicSessionState);
          setLoading(false);
          setConnectionWarning(null);
        }
      } catch {
        // ignore malformed heartbeat
      }
    };
    es.onerror = () => {
      setConnectionWarning('Connection temporarily interrupted — syncing automatically...');
    };

    // Light safety polling fallback every 8s if SSE drops on mobile sleep
    const poll = setInterval(() => {
      void fetchLatestState();
    }, 8000);

    return () => {
      es.close();
      clearInterval(poll);
    };
  }, [sessionId, studentSession, navigate, fetchLatestState]);

  // Reset local option selection whenever the active question changes
  const activeQuestionKey = publicState?.activeQuestion
    ? `${publicState.activeQuestion.id}_v${publicState.activeQuestion.version}_rev${publicState.stateRevision}`
    : null;
  const activeSubmissionSlot = publicState?.activeQuestion
    ? `${publicState.activeQuestion.id}_v${publicState.activeQuestion.version}`
    : null;

  useEffect(() => {
    if (activeSubmissionSlot && activeSubmissionSlot !== prevQuestionKeyRef.current) {
      prevQuestionKeyRef.current = activeSubmissionSlot;
      setSelectedOptionId(null);
      setConfidence(null);
      setSubmitError(null);
      questionShownAtRef.current = Date.now();
    }
  }, [activeSubmissionSlot, activeQuestionKey]);

  const hasSubmittedActive = activeSubmissionSlot
    ? Array.from(submittedKeys).some((k) => k.startsWith(activeSubmissionSlot))
    : false;

  const handleSubmitResponse = async () => {
    if (!sessionId || !studentSession || !publicState?.activeQuestion || !selectedOptionId) return;

    setSubmitting(true);
    setSubmitError(null);
    const durationMs = Math.max(0, Date.now() - questionShownAtRef.current);

    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/responses`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${studentSession.studentToken}`,
        },
        body: JSON.stringify({
          questionId: publicState.activeQuestion.id,
          questionVersion: publicState.activeQuestion.version,
          selectedOptionId,
          confidence: publicState.confidenceEnabled ? confidence : null,
          clientStateRevision: publicState.stateRevision,
          durationMs,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setSubmitError(body.error || 'Could not record your answer.');
        if (body.code === 'STALE_REVISION' || body.code === 'SUPERSEDED_QUESTION') {
          void fetchLatestState();
        }
        return;
      }

      const key = `${body.questionId}_v${body.questionVersion}_${body.attemptId}`;
      setSubmittedKeys((prev) => {
        const next = new Set(prev);
        next.add(key);
        try {
          const updated: StoredStudentSession = {
            ...studentSession,
            submittedQuestionKeys: Array.from(next),
          };
          sessionStorage.setItem(`conceptlens_student_${sessionId}`, JSON.stringify(updated));
          setStudentSession(updated);
        } catch {
          // ignore
        }
        return next;
      });
      setLastSelectedByQuestion((prev) => ({
        ...prev,
        [publicState.activeQuestion!.id]: selectedOptionId,
      }));
    } catch {
      setSubmitError('Network error while submitting. Please tap Submit again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading || !publicState || !studentSession) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1120] p-6 text-slate-700 dark:text-slate-300">
        <Loader2 className="w-7 h-7 animate-spin text-indigo-600 mb-3" aria-hidden="true" />
        <p className="text-sm font-medium">Connecting to classroom...</p>
      </div>
    );
  }

  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Compact Mobile-First Header */}
      <header className="sticky top-0 z-20 bg-white dark:bg-[#0F172A] border-b border-slate-200 dark:border-slate-800 px-4 py-3">
        <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-display font-bold text-slate-900 dark:text-white truncate">
              {publicState.title}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {publicState.subject} · {publicState.topic}
            </p>
          </div>
          <div className="text-right shrink-0 flex items-center gap-3">
            <div>
              <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                {studentSession.displayName}
              </p>
              <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {publicState.code}
              </p>
            </div>
            <Link
              to="/join"
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            >
              <LogOut className="w-3 h-3" aria-hidden="true" />
              Leave Session
            </Link>
          </div>
        </div>
      </header>

      {connectionWarning && (
        <div
          role="status"
          className="bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800 px-4 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-center gap-2"
        >
          <span>{connectionWarning}</span>
          <button
            type="button"
            onClick={() => void fetchLatestState()}
            className="inline-flex items-center gap-1 underline font-medium"
          >
            <RefreshCw className="w-3 h-3" aria-hidden="true" />
            Refresh
          </button>
        </div>
      )}

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-6 sm:py-10 flex flex-col">
        {/* STATE 1: LOBBY */}
        {(publicState.state === 'CREATED' || publicState.state === 'LOBBY') && (
          <div className="my-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 text-center">
            <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white mb-2">
              You&apos;re in the classroom
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mb-6">
              Joined as{' '}
              <strong className="text-slate-900 dark:text-white">
                {studentSession.displayName}
              </strong>{' '}
              · <span className="tabular-nums">{publicState.participantCount}</span> participant
              {publicState.participantCount === 1 ? '' : 's'} connected.
            </p>

            <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-4 mb-6 text-left text-sm space-y-1.5">
              <p>
                <span className="text-slate-500 dark:text-slate-400">Subject:</span>{' '}
                <span className="font-medium">{publicState.subject}</span>
              </p>
              <p>
                <span className="text-slate-500 dark:text-slate-400">Topic:</span>{' '}
                <span className="font-medium">{publicState.topic}</span>
              </p>
            </div>

            <div className="inline-flex items-center justify-center gap-2 text-sm text-indigo-700 dark:text-indigo-400 font-medium">
              <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Waiting for your educator to start the next question...</span>
            </div>
          </div>
        )}

        {/* STATE 2: QUESTION ACTIVE */}
        {publicState.state === 'QUESTION_ACTIVE' && publicState.activeQuestion && (
          <div className="space-y-5">
            {/* Progress indicator */}
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-indigo-700 dark:text-indigo-400 tabular-nums">
                Question {publicState.activeQuestion.questionIndex} of{' '}
                {publicState.activeQuestion.totalQuestions}
                {publicState.activeQuestion.isVerification ? ' · Follow-up Check' : ''}
              </span>
              <span className="tabular-nums">
                {publicState.activeResponseCount} of {publicState.participantCount} submitted
              </span>
            </div>

            <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-indigo-600 transition-all duration-300"
                style={{
                  width: `${Math.round(
                    (publicState.activeQuestion.questionIndex /
                      Math.max(1, publicState.activeQuestion.totalQuestions)) *
                      100
                  )}%`,
                }}
              />
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-7">
              <h1 className="text-lg sm:text-xl font-display font-semibold text-slate-900 dark:text-white leading-snug mb-6">
                <MathText text={publicState.activeQuestion.text} />
              </h1>

              {hasSubmittedActive ? (
                <div className="py-6 text-center space-y-3">
                  <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                    Response recorded
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 max-w-sm mx-auto">
                    Thank you! Your educator will review the class responses and share the
                    explanation once everyone has finished.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  <div role="radiogroup" aria-label="Answer choices" className="space-y-3">
                    {publicState.activeQuestion.options.map((opt, idx) => {
                      const isSelected = selectedOptionId === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => {
                            setSelectedOptionId(opt.id);
                            if (submitError) setSubmitError(null);
                          }}
                          className={`w-full min-h-[56px] text-left px-4 py-3.5 rounded-xl border transition-colors flex items-center gap-3.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
                            isSelected
                              ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-600 text-indigo-950 dark:text-indigo-100'
                              : 'bg-slate-50/70 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 hover:border-indigo-400'
                          }`}
                        >
                          <span
                            className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm font-mono font-semibold shrink-0 ${
                              isSelected
                                ? 'bg-indigo-700 text-white'
                                : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {letters[idx] ?? idx + 1}
                          </span>
                          <span className="text-base leading-snug">
                            <MathText text={opt.text} />
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Optional Teacher-Configurable Confidence Selector */}
                  {publicState.confidenceEnabled && (
                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                      <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2.5">
                        How sure do you feel about this choice?{' '}
                        <span className="text-slate-400">(optional)</span>
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {CONFIDENCE_OPTIONS.map((c) => {
                          const active = confidence === c.value;
                          return (
                            <button
                              key={c.value}
                              type="button"
                              onClick={() => setConfidence(active ? null : c.value)}
                              className={`min-h-[44px] px-2.5 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors ${
                                active
                                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                                  : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-400'
                              }`}
                            >
                              {c.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {submitError && (
                    <p
                      role="alert"
                      className="text-sm text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg p-3"
                    >
                      {submitError}
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={!selectedOptionId || submitting}
                    onClick={handleSubmitResponse}
                    className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 px-5 py-3 text-base font-semibold text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-xl transition-colors disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                  >
                    <Send className="w-4 h-4" aria-hidden="true" />
                    {submitting ? 'Submitting...' : 'Submit Answer'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* STATE 3: QUESTION CLOSED */}
        {publicState.state === 'QUESTION_CLOSED' && publicState.activeQuestion && (
          <div className="my-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 text-center">
            <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white mb-2">
              Submissions closed
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mb-4">
              Your educator is reviewing the class responses and will release the explanation
              shortly.
            </p>
            <p className="text-xs font-mono text-slate-500 tabular-nums">
              {publicState.activeResponseCount} of {publicState.participantCount} responses
              collected
            </p>
          </div>
        )}

        {/* STATE 4: RESULTS RELEASED */}
        {publicState.state === 'RESULTS' &&
          publicState.activeQuestion &&
          publicState.releasedSummary && (
            <div className="space-y-5">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-7">
                <p className="text-xs font-medium text-indigo-700 dark:text-indigo-400 mb-2">
                  Class Discussion · Question {publicState.activeQuestion.questionIndex}
                </p>
                <h1 className="text-lg sm:text-xl font-display font-semibold text-slate-900 dark:text-white mb-5">
                  <MathText text={publicState.activeQuestion.text} />
                </h1>

                <div className="space-y-3 mb-6">
                  {publicState.releasedSummary.diagnosticInsights.map((item, idx) => {
                    const isMyChoice =
                      lastSelectedByQuestion[publicState.activeQuestion!.id] === item.optionId;
                    return (
                      <div
                        key={item.optionId}
                        className={`p-3.5 rounded-lg border ${
                          item.isCorrect
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800'
                            : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3 mb-1.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="font-mono text-xs font-semibold text-slate-500">
                              {letters[idx] ?? idx + 1}
                            </span>
                            <span className="text-sm font-medium text-slate-900 dark:text-white">
                              <MathText text={item.optionText} />
                            </span>
                            {item.isCorrect && (
                              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                Correct answer
                              </span>
                            )}
                            {isMyChoice && (
                              <span className="text-xs text-indigo-700 dark:text-indigo-400 font-medium">
                                · Your choice
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums shrink-0">
                            {item.percentage}% ({item.count})
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full ${
                              item.isCorrect ? 'bg-emerald-600' : 'bg-indigo-500/70'
                            }`}
                            style={{ width: `${item.percentage}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {publicState.releasedSummary.explanation && (
                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Explanation
                    </p>
                    <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                      <MathText text={publicState.releasedSummary.explanation} />
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

        {/* STATE 5: COMPLETED */}
        {publicState.state === 'COMPLETED' && (
          <div className="my-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 text-center">
            <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white mb-2">
              Session complete
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto mb-6">
              Thank you for participating in <strong>{publicState.title}</strong>. Every response
              helps your educator tailor upcoming lessons to how the class thinks.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <Link
                to="/student"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors"
              >
                Return to Student Portal
              </Link>
              <Link
                to="/join"
                className="w-full sm:w-auto inline-flex items-center justify-center px-5 py-3 text-sm font-medium text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                Join Another Session
              </Link>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
