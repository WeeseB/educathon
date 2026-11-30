import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { ArrowLeft, CheckCircle2, Loader2, Lock, Maximize2, Minimize2, Radio, ShieldCheck, Users } from 'lucide-react';
import { MathText } from '../components/MathText';
import { BrandLogo } from '../components/BrandLogo';
import { useT } from '../i18n/t';
import type { BadgeTone } from '../design/ui/Badge';
import { cn } from '../design/components';
import type { PublicSessionState } from '../types/domain';

/** Projector-sized status pill (same tone palette as Badge, larger scale). */
const PILL_TONE: Partial<Record<BadgeTone, string>> = {
  accent: 'bg-accent-soft text-accent-text ring-accent/30',
  attained: 'bg-attained-soft text-attained ring-attained/30',
  partial: 'bg-partial-soft text-partial ring-partial/30',
  formative: 'bg-formative-soft text-formative ring-formative/30',
  neutral: 'bg-subtle text-muted ring-line',
};

function ProjectorPill({ tone, children }: { tone: BadgeTone; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm font-semibold whitespace-nowrap ring-1 ring-inset [&>svg]:size-4',
        PILL_TONE[tone] ?? PILL_TONE.neutral,
      )}
    >
      {children}
    </span>
  );
}

/** Thick high-contrast bar for projector distances. */
function ProjectorBar({ value, max = 100, fill, label }: { value: number; max?: number; fill: string; label?: string }) {
  const pct = Math.max(0, Math.min(100, (value / (max || 1)) * 100));
  return (
    <div
      role={label ? 'progressbar' : undefined}
      aria-label={label}
      aria-valuemin={label ? 0 : undefined}
      aria-valuemax={label ? max : undefined}
      aria-valuenow={label ? Math.round(value) : undefined}
      aria-hidden={label ? undefined : true}
      className="h-4 w-full overflow-hidden rounded-full bg-subtle"
    >
      <div className={cn('h-full rounded-full transition-[width] duration-500 ease-ui-out', fill)} style={{ width: `${pct}%` }} />
    </div>
  );
}

interface PresentationPayload {
  publicState: PublicSessionState;
  aggregateMisconceptions: Array<{
    misconceptionId: string;
    title: string;
    studentsAssessed: number;
    studentsWithSupportingEvidence: number;
    studentsWithRepeatedIndication: number;
  }>;
  interventionSummaries: Array<{
    misconceptionTitle: string;
    matchedStudentCount: number;
    matchedBeforePercent: number | null;
    matchedAfterPercent: number | null;
    percentagePointChange: number | null;
  }>;
}

export const PresentationPage: React.FC = () => {
  const { sessionId } = useParams<{ sessionId: string }>();
  const t = useT();
  const [data, setData] = useState<PresentationPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const loadData = useCallback(async () => {
    if (!sessionId) return;
    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/presentation`);
      if (!res.ok) {
        setError('Presentation classroom session not found.');
        return;
      }
      const body = (await res.json()) as PresentationPayload;
      setData(body);
      setError(null);
    } catch {
      setError('Unable to reach classroom stream.');
    }
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId) return;
    void loadData();

    const es = new EventSource(`/api/sessions/${encodeURIComponent(sessionId)}/stream`);
    es.onmessage = () => {
      void loadData();
    };
    const poll = setInterval(() => void loadData(), 6000);
    return () => {
      es.close();
      clearInterval(poll);
    };
  }, [sessionId, loadData]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // ignore if fullscreen blocked by iframe sandbox
    }
  };

  if (error) {
    return (
      <div data-theme="dark" className="flex min-h-screen flex-col items-center justify-center bg-page p-8 text-center text-ink">
        <h1 className="m-0 mb-3 text-3xl font-semibold tracking-tight">{t('Presentation unavailable')}</h1>
        <p className="m-0 mb-6 text-lg text-muted">{error}</p>
        <Link
          to="/teacher"
          className="inline-flex h-11 items-center rounded-control bg-accent px-5 text-sm font-semibold text-accent-fg hover:bg-accent-hover"
        >
          {t('Return to Teacher Dashboard')}
        </Link>
      </div>
    );
  }

  if (!data) {
    return (
      <div data-theme="dark" className="flex min-h-screen items-center justify-center gap-3 bg-page text-xl text-muted">
        <Loader2 className="size-6 animate-spin" aria-hidden="true" />
        <span role="status">{t('Loading classroom display...')}</span>
      </div>
    );
  }

  const { publicState, aggregateMisconceptions, interventionSummaries } = data;
  const joinUrl = `${window.location.origin}/join/${publicState.code}`;
  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];

  const stateBadge: Record<string, { tone: BadgeTone; label: string }> = {
    CREATED: { tone: 'accent', label: t('Lobby') },
    LOBBY: { tone: 'accent', label: t('Lobby') },
    QUESTION_ACTIVE: { tone: 'attained', label: t('Accepting responses') },
    QUESTION_CLOSED: { tone: 'partial', label: t('Submissions closed') },
    RESULTS: { tone: 'formative', label: t('Results released') },
    COMPLETED: { tone: 'neutral', label: t('Session complete') },
  };
  const currentBadge = stateBadge[publicState.state] ?? { tone: 'neutral' as BadgeTone, label: publicState.state };

  return (
    <div data-theme="dark" className="flex min-h-screen flex-col bg-page text-ink">
      {/* High-contrast projector header */}
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-line bg-surface px-6 py-4 lg:px-10">
        <div className="flex min-w-0 items-center gap-4">
          <BrandLogo variant="horizontal" size="md" tone="dark" />
          <span className="hidden h-8 w-px bg-line-strong sm:block" aria-hidden="true" />
          <div className="min-w-0">
            <h1 className="m-0 truncate text-xl font-semibold text-ink">{publicState.title}</h1>
            <p className="m-0 truncate text-sm text-muted">
              {publicState.subject} · {publicState.topic}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <ProjectorPill tone={currentBadge.tone}>
            {publicState.state === 'QUESTION_ACTIVE' && (
              <span className="size-2 animate-pulse rounded-full bg-current motion-reduce:animate-none" aria-hidden />
            )}
            {currentBadge.label}
          </ProjectorPill>
          <div className="flex items-center gap-2 font-mono text-lg text-attained tabular-nums">
            <Users className="size-5" aria-hidden="true" />
            <span>{t('{n} joined', { n: publicState.participantCount })}</span>
          </div>
          <div className="rounded-control border border-line-strong bg-subtle px-3.5 py-1.5 font-mono text-xl font-bold tracking-[0.25em] text-ink">
            {publicState.code}
          </div>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? t('Exit full screen') : t('Enter full screen')}
            className="inline-flex size-10 items-center justify-center rounded-control border border-line-strong text-muted transition-colors hover:bg-hover hover:text-ink"
          >
            {isFullscreen ? <Minimize2 className="size-5" aria-hidden="true" /> : <Maximize2 className="size-5" aria-hidden="true" />}
          </button>
          <Link
            to={`/teacher?session=${encodeURIComponent(publicState.sessionId)}&tab=live`}
            className="inline-flex h-10 items-center gap-1.5 rounded-control px-3 text-sm font-medium whitespace-nowrap text-muted transition-colors hover:bg-hover hover:text-ink"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {t('Controls')}
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col justify-center px-6 py-10 lg:px-10">
        {/* LOBBY VIEW: large QR and joining instructions */}
        {(publicState.state === 'CREATED' || publicState.state === 'LOBBY') && (
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
            <div className="min-w-0 space-y-7 lg:col-span-7">
              <p className="m-0 text-xl font-medium text-attained">{t('Join from any smartphone — no account required')}</p>
              <h2 className="m-0 text-5xl leading-[1.1] font-semibold tracking-tight text-ink xl:text-6xl">
                {t('Scan the QR code or enter code')}{' '}
                <span className="font-mono tracking-[0.12em] text-accent-text">{publicState.code}</span>
              </h2>
              <p className="m-0 rounded-card border border-line bg-surface px-5 py-4 font-mono text-xl break-all text-muted">{joinUrl}</p>
              <div className="grid max-w-xl grid-cols-2 gap-4">
                <div className="rounded-card border border-line bg-surface p-5">
                  <p className="m-0 font-mono text-6xl font-bold text-ink tabular-nums">{publicState.participantCount}</p>
                  <p className="m-0 mt-2 text-base text-muted">{t('Students connected')}</p>
                </div>
                <div className="rounded-card border border-line bg-surface p-5">
                  <p className="m-0 font-mono text-6xl font-bold text-ink tabular-nums">{publicState.questionCount}</p>
                  <p className="m-0 mt-2 text-base text-muted">{t('Prepared diagnostic questions')}</p>
                </div>
              </div>
            </div>

            <div className="flex justify-center lg:col-span-5">
              {/* QR card stays white for reliable scanning on any projector */}
              <div className="rounded-[24px] bg-white p-8 shadow-float">
                <QRCodeSVG value={joinUrl} size={300} level="M" includeMargin={false} />
                <p className="m-0 mt-5 text-center font-mono text-3xl font-bold tracking-[0.3em] text-black">{publicState.code}</p>
              </div>
            </div>
          </div>
        )}

        {/* ACTIVE / CLOSED QUESTION VIEW */}
        {(publicState.state === 'QUESTION_ACTIVE' || publicState.state === 'QUESTION_CLOSED') &&
          publicState.activeQuestion && (
            <div className="space-y-8">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <p className="m-0 flex items-center gap-3 text-xl font-medium text-accent-text tabular-nums">
                  {t('Question {n} of {total}', {
                    n: publicState.activeQuestion.questionIndex,
                    total: publicState.activeQuestion.totalQuestions,
                  })}
                  <ProjectorPill tone={publicState.state === 'QUESTION_CLOSED' ? 'partial' : 'attained'}>
                    {publicState.state === 'QUESTION_CLOSED' ? <Lock aria-hidden /> : <Radio aria-hidden />}
                    {publicState.state === 'QUESTION_CLOSED' ? t('Submissions closed') : t('Accepting responses')}
                  </ProjectorPill>
                </p>
                <div className="min-w-[16rem] space-y-2">
                  <p className="m-0 text-right font-mono text-3xl font-bold text-attained tabular-nums">
                    {t('{n} / {total} submitted', {
                      n: publicState.activeResponseCount,
                      total: publicState.participantCount,
                    })}
                  </p>
                  <ProjectorBar
                    value={publicState.activeResponseCount}
                    max={Math.max(1, publicState.participantCount)}
                    fill="bg-attained"
                    label={t('Responses received')}
                  />
                </div>
              </div>

              <h2 className="m-0 text-4xl leading-snug font-semibold text-ink xl:text-5xl">
                <MathText text={publicState.activeQuestion.text} />
              </h2>

              <div className="grid grid-cols-1 gap-5 pt-2 md:grid-cols-2">
                {publicState.activeQuestion.options.map((opt, idx) => (
                  <div key={opt.id} className="flex items-center gap-5 rounded-card border-2 border-line-strong bg-surface p-6">
                    <span className="flex size-14 shrink-0 items-center justify-center rounded-[12px] bg-accent font-mono text-3xl font-bold text-accent-fg">
                      {letters[idx] ?? idx + 1}
                    </span>
                    <span className="min-w-0 text-2xl leading-snug text-ink xl:text-3xl">
                      <MathText text={opt.text} />
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

        {/* RELEASED AGGREGATE RESULTS & MISCONCEPTION INSIGHTS (NEVER EXPOSES INDIVIDUAL NAMES) */}
        {publicState.state === 'RESULTS' &&
          publicState.activeQuestion &&
          publicState.releasedSummary && (
            <div className="space-y-8">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <p className="m-0 text-xl font-medium text-attained">
                  {t('Aggregate Class Results · {n} responses', { n: publicState.releasedSummary.totalResponses })}
                </p>
                <p className="m-0 flex items-center gap-2 text-sm text-muted">
                  <ShieldCheck className="size-4 text-attained" aria-hidden="true" />
                  {t('Public display — individual student responses remain private')}
                </p>
              </div>

              <h2 className="m-0 text-3xl leading-snug font-semibold text-ink xl:text-4xl">
                <MathText text={publicState.activeQuestion.text} />
              </h2>

              <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
                <div className="space-y-4 lg:col-span-7">
                  {publicState.releasedSummary.diagnosticInsights.map((item, idx) => (
                    <div
                      key={item.optionId}
                      className={cn(
                        'rounded-card border-2 p-5',
                        item.isCorrect ? 'border-attained bg-attained-soft' : 'border-line bg-surface',
                      )}
                    >
                      <div className="mb-3 flex items-center justify-between gap-4">
                        <div className="flex min-w-0 flex-wrap items-center gap-3">
                          <span className="font-mono text-xl font-bold text-faint">{letters[idx]}</span>
                          <span className="text-xl font-semibold text-ink">
                            <MathText text={item.optionText} />
                          </span>
                          {item.isCorrect && (
                            <ProjectorPill tone="attained">
                              <CheckCircle2 aria-hidden />
                              {t('Correct')}
                            </ProjectorPill>
                          )}
                        </div>
                        <span className="shrink-0 font-mono text-2xl font-bold text-ink tabular-nums">
                          {item.percentage}% <span className="text-lg text-muted">({item.count})</span>
                        </span>
                      </div>
                      <ProjectorBar value={item.percentage} fill={item.isCorrect ? 'bg-attained' : 'bg-descriptive'} />
                      {!item.isCorrect && item.diagnosticStatus === 'diagnostic' && item.count > 0 && (
                        <p className="m-0 mt-3 text-base text-descriptive">
                          {t('Possible reasoning pattern:')} <MathText text={item.reasoningPathway} />
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                <div className="space-y-5 lg:col-span-5">
                  <div className="rounded-card border border-line bg-surface p-6">
                    <h3 className="m-0 mb-2 text-overline font-semibold tracking-[0.08em] text-faint uppercase">{t('Explanation')}</h3>
                    <p className="m-0 text-xl leading-relaxed text-ink">
                      <MathText text={publicState.releasedSummary.explanation} />
                    </p>
                  </div>

                  {interventionSummaries.length > 0 && (
                    <div className="rounded-card border border-line bg-surface p-6">
                      <h3 className="m-0 mb-4 text-overline font-semibold tracking-[0.08em] text-attained uppercase">
                        {t('Before & After Intervention (Matched Cohort)')}
                      </h3>
                      <div className="space-y-5">
                        {interventionSummaries.map((iv, i) => (
                          <div key={i} className="space-y-2">
                            <p className="m-0 text-base font-medium text-ink">{iv.misconceptionTitle}</p>
                            <div className="grid grid-cols-3 gap-3 pt-1 font-mono tabular-nums">
                              <div className="rounded-control bg-subtle p-3">
                                <p className="m-0 text-xs text-faint">{t('Before')}</p>
                                <p className="m-0 text-2xl font-bold text-ink">{iv.matchedBeforePercent ?? '—'}%</p>
                              </div>
                              <div className="rounded-control bg-subtle p-3">
                                <p className="m-0 text-xs text-faint">{t('After')}</p>
                                <p className="m-0 text-2xl font-bold text-attained">{iv.matchedAfterPercent ?? '—'}%</p>
                              </div>
                              <div className="rounded-control bg-subtle p-3">
                                <p className="m-0 text-xs text-faint">{t('Change')}</p>
                                <p className="m-0 text-2xl font-bold text-formative">
                                  {iv.percentagePointChange !== null
                                    ? `${iv.percentagePointChange >= 0 ? '+' : ''}${iv.percentagePointChange} pp`
                                    : '—'}
                                </p>
                              </div>
                            </div>
                            <p className="m-0 text-xs text-faint">
                              {t('Based on {n} students who answered both items.', { n: iv.matchedStudentCount })}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

        {/* COMPLETED SUMMARY */}
        {publicState.state === 'COMPLETED' && (
          <div className="mx-auto max-w-4xl space-y-6 text-center">
            <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-attained-soft text-attained">
              <CheckCircle2 className="size-8" aria-hidden="true" />
            </div>
            <h2 className="m-0 text-5xl font-semibold tracking-tight text-ink">{t('Assessment Complete')}</h2>
            <p className="m-0 text-2xl text-muted">
              {t('{n} students participated in {title}.', { n: publicState.participantCount, title: publicState.title })}
            </p>
            {aggregateMisconceptions.length > 0 && (
              <div className="grid grid-cols-1 gap-4 pt-4 text-left md:grid-cols-2">
                {aggregateMisconceptions.slice(0, 4).map((m) => (
                  <div key={m.misconceptionId} className="rounded-card border border-line bg-surface p-5">
                    <p className="m-0 text-lg font-semibold text-ink">{m.title}</p>
                    <p className="m-0 mt-1 text-sm text-muted tabular-nums">
                      {t('{n} of {total} assessed students showed supporting responses ({repeated} repeated)', {
                        n: m.studentsWithSupportingEvidence,
                        total: m.studentsAssessed,
                        repeated: m.studentsWithRepeatedIndication,
                      })}
                    </p>
                    {m.studentsAssessed > 0 && (
                      <div className="mt-3">
                        <ProjectorBar value={m.studentsWithSupportingEvidence} max={m.studentsAssessed} fill="bg-partial" label={m.title} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
