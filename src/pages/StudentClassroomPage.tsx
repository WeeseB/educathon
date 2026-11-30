import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Compass,
  Eye,
  Loader2,
  Lock,
  RefreshCw,
  Send,
  Users,
  WifiOff,
} from 'lucide-react';
import { MathText } from '../components/MathText';
import { useT } from '../i18n/t';
import { Badge, type BadgeTone } from '../design/ui/Badge';
import { ProgressBar, cn } from '../design/components';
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
  const t = useT();

  const routeState = (location.state || {}) as {
    participant?: ClassroomParticipant;
    studentToken?: string;
    initialPublicState?: PublicSessionState;
    submittedQuestionKeys?: string[];
  };

  const [studentSession, setStudentSession] = useState<StoredStudentSession | null>(() => {
    if (sessionId && routeState.participant && routeState.studentToken) {
      return {
        sessionId,
        code: routeState.initialPublicState?.code ?? '',
        participantId: routeState.participant.id,
        displayName: routeState.participant.displayName,
        studentToken: routeState.studentToken,
        submittedQuestionKeys: routeState.submittedQuestionKeys ?? [],
      };
    }
    if (!sessionId) return null;
    try {
      const raw = localStorage.getItem(`conceptlens_student_${sessionId}`);
      return raw ? (JSON.parse(raw) as StoredStudentSession) : null;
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
        const parsed = JSON.parse(evt.data) as { type: string; state?: PublicSessionState };
        if (parsed.type === 'state_update' && parsed.state) {
          setPublicState(parsed.state);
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
          localStorage.setItem(`conceptlens_student_${sessionId}`, JSON.stringify(updated));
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
      <div className="flex min-h-screen flex-col items-center justify-center bg-page p-6 text-muted">
        <Loader2 className="mb-3 size-7 animate-spin text-accent-text" aria-hidden="true" />
        <p className="m-0 text-sm font-medium" role="status">
          {t('Connecting to classroom...')}
        </p>
      </div>
    );
  }

  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];

  const confidenceLabel: Record<ConfidenceLevel, string> = {
    not_sure: t('Not sure'),
    somewhat_sure: t('Somewhat sure'),
    very_sure: t('Very sure'),
  };

  const stateBadge: Record<string, { tone: BadgeTone; label: string }> = {
    CREATED: { tone: 'accent', label: t('Lobby') },
    LOBBY: { tone: 'accent', label: t('Lobby') },
    QUESTION_ACTIVE: { tone: 'attained', label: t('Answering open') },
    QUESTION_CLOSED: { tone: 'partial', label: t('Submissions closed') },
    RESULTS: { tone: 'formative', label: t('Results released') },
    COMPLETED: { tone: 'neutral', label: t('Session complete') },
  };
  const currentBadge = stateBadge[publicState.state] ?? { tone: 'neutral' as BadgeTone, label: publicState.state };

  return (
    <div className="flex min-h-screen flex-col bg-page text-ink">
      {/* Compact mobile-first header (well under 15% of mobile height) */}
      <header className="sticky top-0 z-20 border-b border-line bg-surface/90 px-4 py-2.5 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="m-0 truncate text-sm font-semibold text-ink">{publicState.title}</p>
            <p className="m-0 truncate text-xs text-faint">
              {publicState.subject} · {publicState.topic}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <Badge tone={currentBadge.tone} size="sm">
              {publicState.state === 'QUESTION_ACTIVE' && (
                <span className="size-1.5 animate-pulse rounded-full bg-current motion-reduce:animate-none" aria-hidden />
              )}
              {currentBadge.label}
            </Badge>
            <p className="m-0 max-w-[9rem] truncate text-[11px] text-faint">
              <span className="font-medium text-muted">{studentSession.displayName}</span>
              <span className="font-mono"> · {publicState.code}</span>
            </p>
          </div>
        </div>
      </header>

      {connectionWarning && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 border-b border-partial/25 bg-partial-soft px-4 py-2 text-xs text-ink"
        >
          <WifiOff className="size-3.5 shrink-0 text-partial" aria-hidden="true" />
          <span>{connectionWarning}</span>
          <button
            type="button"
            onClick={() => void fetchLatestState()}
            className="inline-flex min-h-8 items-center gap-1 rounded-control px-2 font-medium text-partial underline hover:bg-surface/60"
          >
            <RefreshCw className="size-3" aria-hidden="true" />
            {t('Refresh')}
          </button>
        </div>
      )}

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-5 sm:py-10">
        {/* STATE 1: LOBBY */}
        {(publicState.state === 'CREATED' || publicState.state === 'LOBBY') && (
          <div className="my-auto rounded-card border border-line bg-surface p-6 text-center shadow-raise sm:p-8">
            <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-attained-soft text-attained">
              <CheckCircle2 className="size-7" aria-hidden="true" />
            </div>
            <Badge tone="accent" className="mb-3">
              {t('Lobby')}
            </Badge>
            <h1 className="m-0 mb-2 text-xl font-semibold tracking-tight text-ink sm:text-2xl">
              {t('You’re in the classroom')}
            </h1>
            <p className="m-0 mb-6 text-sm text-muted">
              {t('Joined as')} <strong className="text-ink">{studentSession.displayName}</strong>
            </p>

            <div className="mb-6 grid grid-cols-1 gap-2 text-left text-sm sm:grid-cols-3">
              <div className="min-w-0 rounded-control border border-line bg-subtle px-3.5 py-3">
                <p className="m-0 text-overline font-semibold tracking-[0.08em] text-faint uppercase">{t('Subject')}</p>
                <p className="m-0 mt-0.5 truncate font-medium text-ink">{publicState.subject}</p>
              </div>
              <div className="min-w-0 rounded-control border border-line bg-subtle px-3.5 py-3">
                <p className="m-0 text-overline font-semibold tracking-[0.08em] text-faint uppercase">{t('Topic')}</p>
                <p className="m-0 mt-0.5 truncate font-medium text-ink">{publicState.topic}</p>
              </div>
              <div className="min-w-0 rounded-control border border-line bg-subtle px-3.5 py-3">
                <p className="m-0 text-overline font-semibold tracking-[0.08em] text-faint uppercase">{t('Connected')}</p>
                <p className="m-0 mt-0.5 flex items-center gap-1.5 font-medium text-ink tabular-nums">
                  <Users className="size-3.5 text-faint" aria-hidden="true" />
                  {publicState.participantCount}
                </p>
              </div>
            </div>

            <div className="inline-flex items-center justify-center gap-2 rounded-full bg-accent-soft px-4 py-2 text-sm font-medium text-accent-text">
              <Clock className="size-4 shrink-0" aria-hidden="true" />
              <span>{t('Waiting for your teacher to start the next question...')}</span>
            </div>
          </div>
        )}

        {/* STATE 2: QUESTION ACTIVE */}
        {publicState.state === 'QUESTION_ACTIVE' && publicState.activeQuestion && (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="flex items-center gap-2 font-semibold text-accent-text tabular-nums">
                  {t('Question {n} of {total}', {
                    n: publicState.activeQuestion.questionIndex,
                    total: publicState.activeQuestion.totalQuestions,
                  })}
                  {publicState.activeQuestion.isVerification && (
                    <Badge tone="descriptive" size="sm">
                      {t('Follow-up Check')}
                    </Badge>
                  )}
                </span>
                <span className="text-faint tabular-nums">
                  {t('{n} of {total} submitted', {
                    n: publicState.activeResponseCount,
                    total: publicState.participantCount,
                  })}
                </span>
              </div>
              <ProgressBar
                value={publicState.activeQuestion.questionIndex}
                max={Math.max(1, publicState.activeQuestion.totalQuestions)}
                label={t('Quiz progress')}
              />
            </div>

            <div className="rounded-card border border-line bg-surface p-5 shadow-raise sm:p-7">
              <h1 className="m-0 mb-6 text-lg leading-snug font-semibold text-ink sm:text-xl">
                <MathText text={publicState.activeQuestion.text} />
              </h1>

              {hasSubmittedActive ? (
                <div className="space-y-3 py-6 text-center">
                  <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-attained-soft text-attained">
                    <CheckCircle2 className="size-7" aria-hidden="true" />
                  </div>
                  <Badge tone="attained">{t('Response recorded')}</Badge>
                  <p className="m-0 mx-auto max-w-sm text-sm text-muted">
                    {t('Thank you! Your teacher will review the class responses and share the explanation once everyone has finished.')}
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  <div role="radiogroup" aria-label={t('Answer choices')} className="space-y-2.5">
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
                          className={cn(
                            'flex min-h-[60px] w-full items-center gap-3.5 rounded-card border-2 px-4 py-3.5 text-left transition-colors duration-120 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                            isSelected
                              ? 'border-accent bg-accent-soft text-ink'
                              : 'border-line bg-surface text-ink hover:border-line-strong hover:bg-hover',
                          )}
                        >
                          <span
                            className={cn(
                              'flex size-9 shrink-0 items-center justify-center rounded-[10px] font-mono text-sm font-semibold',
                              isSelected ? 'bg-accent text-accent-fg' : 'border border-line-strong bg-subtle text-muted',
                            )}
                          >
                            {letters[idx] ?? idx + 1}
                          </span>
                          <span className="min-w-0 text-base leading-snug">
                            <MathText text={opt.text} />
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Optional teacher-configurable confidence selector */}
                  {publicState.confidenceEnabled && (
                    <div className="border-t border-line pt-4">
                      <p id="confidence-label" className="m-0 mb-2.5 text-xs font-medium text-muted">
                        {t('How sure do you feel about this choice?')}{' '}
                        <span className="text-faint">{t('(optional)')}</span>
                      </p>
                      <div
                        role="radiogroup"
                        aria-labelledby="confidence-label"
                        className="grid grid-cols-3 gap-1 rounded-card border border-line bg-subtle p-1"
                      >
                        {CONFIDENCE_OPTIONS.map((c) => {
                          const active = confidence === c.value;
                          return (
                            <button
                              key={c.value}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => setConfidence(active ? null : c.value)}
                              className={cn(
                                'min-h-11 rounded-control px-2 py-2 text-xs font-medium transition-colors duration-120 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus sm:text-sm',
                                active ? 'bg-surface text-ink shadow-raise ring-1 ring-line-strong' : 'text-muted hover:text-ink',
                              )}
                            >
                              {confidenceLabel[c.value]}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {submitError && (
                    <p role="alert" className="m-0 rounded-control border border-gap/20 bg-gap-soft p-3 text-sm text-ink">
                      {submitError}
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={!selectedOptionId || submitting}
                    onClick={handleSubmitResponse}
                    className="inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-card bg-accent px-5 py-3 text-base font-semibold text-accent-fg transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-40"
                  >
                    {submitting ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
                    {submitting ? t('Submitting...') : t('Submit Answer')}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* STATE 3: QUESTION CLOSED */}
        {publicState.state === 'QUESTION_CLOSED' && publicState.activeQuestion && (
          <div className="my-auto rounded-card border border-line bg-surface p-6 text-center shadow-raise sm:p-8">
            <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-partial-soft text-partial">
              <Lock className="size-6" aria-hidden="true" />
            </div>
            <Badge tone="partial" className="mb-3">
              {t('Submissions closed')}
            </Badge>
            <h1 className="m-0 mb-2 text-xl font-semibold tracking-tight text-ink">{t('Hold tight')}</h1>
            <p className="m-0 mb-4 text-sm text-muted">
              {t('Your teacher is reviewing the class responses and will release the explanation shortly.')}
            </p>
            <p className="m-0 font-mono text-xs text-faint tabular-nums">
              {t('{n} of {total} responses collected', {
                n: publicState.activeResponseCount,
                total: publicState.participantCount,
              })}
            </p>
          </div>
        )}

        {/* STATE 4: RESULTS RELEASED */}
        {publicState.state === 'RESULTS' &&
          publicState.activeQuestion &&
          publicState.releasedSummary && (
            <div className="space-y-5">
              <div className="rounded-card border border-line bg-surface p-5 shadow-raise sm:p-7">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <Badge tone="formative">
                    <Eye aria-hidden />
                    {t('Results released')}
                  </Badge>
                  <span className="text-xs font-medium text-faint">
                    {t('Class Discussion · Question {n}', { n: publicState.activeQuestion.questionIndex })}
                  </span>
                </div>
                <h1 className="m-0 mb-5 text-lg font-semibold text-ink sm:text-xl">
                  <MathText text={publicState.activeQuestion.text} />
                </h1>

                <div className="mb-6 space-y-2.5">
                  {publicState.releasedSummary.diagnosticInsights.map((item, idx) => {
                    const isMyChoice =
                      lastSelectedByQuestion[publicState.activeQuestion!.id] === item.optionId;
                    return (
                      <div
                        key={item.optionId}
                        className={cn(
                          'rounded-card border p-3.5',
                          item.isCorrect ? 'border-attained/40 bg-attained-soft' : 'border-line bg-subtle',
                          isMyChoice && !item.isCorrect && 'ring-2 ring-accent/40',
                        )}
                      >
                        <div className="mb-2 flex items-start justify-between gap-3">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-faint">{letters[idx] ?? idx + 1}</span>
                            <span className="text-sm font-medium text-ink">
                              <MathText text={item.optionText} />
                            </span>
                            {item.isCorrect && (
                              <Badge tone="attained" size="sm">
                                <CheckCircle2 aria-hidden />
                                {t('Correct answer')}
                              </Badge>
                            )}
                            {isMyChoice && (
                              <Badge tone="accent" size="sm">
                                {t('Your choice')}
                              </Badge>
                            )}
                          </div>
                          <span className="shrink-0 font-mono text-xs text-muted tabular-nums">
                            {item.percentage}% ({item.count})
                          </span>
                        </div>
                        <ProgressBar
                          value={item.percentage}
                          tone={item.isCorrect ? 'attained' : 'accent'}
                          label={`${letters[idx] ?? idx + 1} ${item.percentage}%`}
                        />
                      </div>
                    );
                  })}
                </div>

                {publicState.releasedSummary.explanation && (
                  <div className="rounded-card border border-line bg-subtle p-4">
                    <p className="m-0 mb-1 text-overline font-semibold tracking-[0.08em] text-faint uppercase">
                      {t('Explanation')}
                    </p>
                    <p className="m-0 text-sm leading-relaxed text-ink">
                      <MathText text={publicState.releasedSummary.explanation} />
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

        {/* STATE 5: COMPLETED */}
        {publicState.state === 'COMPLETED' && (
          <div className="my-auto rounded-card border border-line bg-surface p-6 text-center shadow-raise sm:p-8">
            <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-attained-soft text-attained">
              <CheckCircle2 className="size-7" aria-hidden="true" />
            </div>
            <Badge tone="neutral" className="mb-3">
              {t('Session complete')}
            </Badge>
            <h1 className="m-0 mb-2 text-2xl font-semibold tracking-tight text-ink">{t('Thank you for taking part')}</h1>
            <p className="m-0 mx-auto mb-6 max-w-md text-sm text-muted">
              {t('Thank you for participating in {title}. Every response helps your teacher tailor upcoming lessons to how the class thinks.', {
                title: publicState.title,
              })}
            </p>
            <div className="flex flex-col items-stretch justify-center gap-2.5 sm:flex-row sm:items-center">
              <Link
                to="/careers"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-control bg-accent px-5 text-sm font-semibold text-accent-fg transition-colors hover:bg-accent-hover"
              >
                <Compass className="size-4" aria-hidden="true" />
                {t('Explore Your Future (Optional)')}
              </Link>
              <Link
                to="/"
                className="inline-flex min-h-12 items-center justify-center rounded-control border border-line bg-surface px-5 text-sm font-medium text-ink transition-colors hover:bg-hover"
              >
                {t('Back to Home')}
              </Link>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
