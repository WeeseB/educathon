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
  ListOrdered,
  Play,
  Plus,
  Presentation,
  QrCode,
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
import { EmptyState, Overline, ProgressBar, SectionCard, cn } from '../../design/components';
import { Badge } from '../../design/ui/Badge';
import { Button } from '../../design/ui/Button';
import { useT } from '../../i18n/t';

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

/** Stepper positions for the classroom state machine (purely presentational). */
const STEPS: { key: SessionState; label: string }[] = [
  { key: 'LOBBY', label: 'Lobby' },
  { key: 'QUESTION_ACTIVE', label: 'Active' },
  { key: 'QUESTION_CLOSED', label: 'Closed' },
  { key: 'RESULTS', label: 'Released' },
];

function stepIndex(state: SessionState): number {
  if (state === 'CREATED') return -1;
  if (state === 'COMPLETED') return STEPS.length;
  return STEPS.findIndex((s) => s.key === state);
}

function stateTone(state: SessionState) {
  switch (state) {
    case 'QUESTION_ACTIVE':
      return 'attained' as const;
    case 'QUESTION_CLOSED':
      return 'partial' as const;
    case 'RESULTS':
      return 'accent' as const;
    case 'LOBBY':
      return 'formative' as const;
    default:
      return 'neutral' as const;
  }
}

/** Presence from lastSeenAt: live within 60 s, idle within 5 min, otherwise away. */
function presence(lastSeenAt: string): 'live' | 'idle' | 'away' {
  const ms = Date.now() - new Date(lastSeenAt).getTime();
  if (Number.isNaN(ms)) return 'away';
  if (ms < 60_000) return 'live';
  if (ms < 300_000) return 'idle';
  return 'away';
}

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
  const t = useT();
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
  const current = stepIndex(session.state);
  const busy = busyAction !== null;

  return (
    <div className="space-y-6">
      {/* Control bar */}
      <section className="rounded-card border border-line bg-surface shadow-raise">
        <div className="flex flex-col gap-5 p-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={stateTone(session.state)}>
                {session.state === 'QUESTION_ACTIVE' && <span className="size-1.5 animate-pulse rounded-full bg-current" aria-hidden />}
                {t(STATE_LABELS[session.state])}
              </Badge>
              {session.isDemo && <Badge tone="partial">{t('Interactive Demo Session')}</Badge>}
            </div>
            <h2 className="m-0 text-xl leading-tight font-semibold tracking-tight text-ink sm:text-2xl">{session.title}</h2>
            <p className="m-0 text-[13px] text-muted">
              {session.subject} · {session.topic} · {session.educationalLevel}
            </p>
            <p className="m-0 text-[13px] text-faint">
              {t('{n} participants', { n: participants.length })} · {t('{n} questions queued', { n: questions.length })} ·{' '}
              {session.confidenceEnabled ? t('Confidence check enabled') : t('Confidence check off')}
            </p>
          </div>

          <div className="no-print flex shrink-0 flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => void onRefresh()} disabled={busy}>
              <RefreshCw className="size-4" aria-hidden />
              <span>{t('Sync')}</span>
            </Button>
            <Link
              to={`/present/${session.id}`}
              className="inline-flex h-8 items-center gap-2 rounded-control bg-subtle px-3 text-[13px] font-medium text-ink transition-colors hover:bg-active"
            >
              <Presentation className="size-4 text-accent-text" aria-hidden />
              <span>{t('Presentation Mode')}</span>
            </Link>
          </div>
        </div>

        {/* State stepper */}
        <div className="border-t border-line px-5 py-4">
          <ol className="m-0 grid list-none grid-cols-4 gap-2 p-0" aria-label={t('Classroom state')}>
            {STEPS.map((step, i) => {
              const done = i < current;
              const isCurrent = i === current;
              return (
                <li key={step.key} className="min-w-0" aria-current={isCurrent ? 'step' : undefined}>
                  <div
                    className={cn(
                      'h-1 rounded-full',
                      done ? 'bg-accent' : isCurrent ? 'bg-accent' : 'bg-subtle',
                      isCurrent && session.state === 'QUESTION_ACTIVE' && 'animate-pulse',
                    )}
                    aria-hidden
                  />
                  <div className="mt-2 flex items-center gap-1.5">
                    <span
                      className={cn(
                        'flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums',
                        done && 'bg-accent text-accent-fg',
                        isCurrent && 'bg-accent-soft text-accent-text ring-1 ring-accent ring-inset',
                        !done && !isCurrent && 'bg-subtle text-faint',
                      )}
                    >
                      {done ? <Check className="size-3" aria-hidden /> : i + 1}
                    </span>
                    <span className={cn('truncate text-[13px] font-medium', isCurrent ? 'text-ink' : done ? 'text-muted' : 'text-faint')}>
                      {t(step.label)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        {/* Primary actions per state */}
        <div className="no-print flex flex-wrap items-center gap-2 border-t border-line bg-subtle/40 px-5 py-3.5">
          {session.state === 'CREATED' && (
            <Button variant="primary" disabled={busy} onClick={() => void onTransition('LOBBY')}>
              <Play className="size-4" aria-hidden />
              <span>{t('Open Classroom Lobby')}</span>
            </Button>
          )}

          {(session.state === 'LOBBY' || session.state === 'CREATED') && (
            <Button
              variant={session.state === 'LOBBY' ? 'primary' : 'outline'}
              disabled={busy || !firstApprovedQuestion}
              onClick={() =>
                firstApprovedQuestion &&
                void onTransition('QUESTION_ACTIVE', firstApprovedQuestion.id)
              }
            >
              <Play className="size-4" aria-hidden />
              <span>{t('Publish First Question')}</span>
            </Button>
          )}

          {session.state === 'QUESTION_ACTIVE' && (
            <Button variant="primary" disabled={busy} onClick={() => void onTransition('QUESTION_CLOSED')}>
              <Square className="size-4" aria-hidden />
              <span>Close Submissions</span>
            </Button>
          )}

          {session.state === 'QUESTION_CLOSED' && (
            <Button variant="primary" disabled={busy} onClick={() => void onTransition('RESULTS')}>
              <Eye className="size-4" aria-hidden />
              <span>Release Class Results</span>
            </Button>
          )}

          {(session.state === 'RESULTS' || session.state === 'QUESTION_CLOSED') &&
            nextApprovedQuestion && (
              <Button
                variant={session.state === 'RESULTS' ? 'primary' : 'outline'}
                disabled={busy}
                onClick={() => void onTransition('QUESTION_ACTIVE', nextApprovedQuestion.id)}
              >
                <Play className="size-4" aria-hidden />
                <span>{t('Publish Next Question')}</span>
              </Button>
            )}

          {session.state !== 'COMPLETED' && (
            <Button variant="ghost" className="sm:ml-auto" disabled={busy} onClick={() => void onTransition('COMPLETED')}>
              <StopCircle className="size-4" aria-hidden />
              <span>{t('End Assessment')}</span>
            </Button>
          )}

          {session.state === 'COMPLETED' && (
            <Button variant="primary" disabled={busy} onClick={() => void onTransition('LOBBY')}>
              <Play className="size-4" aria-hidden />
              <span>{t('Reopen Lobby')}</span>
            </Button>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: QR + participants */}
        <div className="space-y-6 lg:col-span-4">
          <SectionCard title={t('Student Join Access')} actions={<QrCode className="size-4 text-faint" aria-hidden />}>
            <div className="flex flex-col items-center text-center">
              <div className="rounded-card border border-line bg-white p-3">
                <QRCodeSVG value={joinUrl} size={156} level="M" includeMargin={false} />
              </div>
              <Overline className="mt-4">{t('Classroom Code')}</Overline>
              <p className="m-0 mt-1 font-mono text-3xl font-bold tracking-[0.2em] text-accent-text tabular-nums">{session.code}</p>
              <div className="no-print mt-4 flex w-full items-center gap-2">
                <Button variant="secondary" size="sm" className="flex-1" onClick={() => void handleCopyLink()}>
                  {copied ? <Check className="size-3.5 text-attained" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
                  <span>{copied ? t('Join Link Copied') : t('Copy Join Link')}</span>
                </Button>
                <Link
                  to={`/join/${session.code}`}
                  className="inline-flex h-8 items-center justify-center gap-1 rounded-control border border-line bg-surface px-3 text-[13px] font-medium text-accent-text transition-colors hover:bg-hover"
                >
                  <span>{t('Test Join')}</span>
                  <ExternalLink className="size-3.5" aria-hidden />
                </Link>
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title={t('Joined Participants')}
            padded={false}
            actions={
              <span className="flex items-center gap-1.5 text-sm font-semibold text-ink tabular-nums">
                <Users className="size-4 text-muted" aria-hidden />
                {participants.length}
              </span>
            }
          >
            {participants.length === 0 ? (
              <p className="m-0 p-5 text-sm leading-6 text-muted">
                {t('No live students have joined yet. Share the QR code or enter code')}{' '}
                <span className="font-mono font-semibold text-ink">{session.code}</span>{' '}
                {t('on any phone or laptop — no student login required.')}
              </p>
            ) : (
              <ul className="scroll-thin m-0 max-h-72 list-none divide-y divide-line overflow-y-auto p-0">
                {participants.map((p) => {
                  const status = presence(p.lastSeenAt);
                  return (
                    <li key={p.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                      <span
                        className={cn(
                          'size-2 shrink-0 rounded-full',
                          status === 'live' ? 'bg-attained' : status === 'idle' ? 'bg-partial' : 'bg-line-strong',
                        )}
                        role="img"
                        aria-label={status === 'live' ? t('Online') : status === 'idle' ? t('Idle') : t('Away')}
                      />
                      <span className="min-w-0 flex-1 truncate font-medium text-ink">{p.displayName}</span>
                      {p.isSynthetic && <Badge size="sm" tone="neutral">{t('Demo')}</Badge>}
                      <span className="text-xs text-faint tabular-nums">
                        {new Date(p.joinedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </SectionCard>
        </div>

        {/* Right: live monitor + queue */}
        <div className="space-y-6 lg:col-span-8">
          <SectionCard
            title={t('Active Question Monitor')}
            actions={
              activeQuestion && (
                <Badge tone="accent" className="tabular-nums">
                  {t('{n} / {total} responses received', { n: responseCount, total: participants.length })}
                </Badge>
              )
            }
          >
            {activeQuestion ? (
              <div className="space-y-4">
                <ProgressBar
                  value={responseCount}
                  max={Math.max(participants.length, 1)}
                  label={t('Response progress')}
                />
                <div className="text-[17px] leading-7 font-medium text-ink">
                  <MathText text={activeQuestion.text} />
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {activeQuestion.options.map((opt, idx) => {
                    const count = publicState?.releasedSummary?.optionCounts[opt.id];
                    const total = publicState?.releasedSummary?.totalResponses ?? 0;
                    const pct =
                      typeof count === 'number' && total > 0 ? Math.round((count / total) * 100) : null;
                    return (
                      <div
                        key={opt.id}
                        className={cn(
                          'rounded-control border p-3 text-sm',
                          opt.isCorrect ? 'border-attained/30 bg-attained-soft' : 'border-line bg-subtle/50',
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-start gap-2">
                            <span
                              className={cn(
                                'flex size-5 shrink-0 items-center justify-center rounded-[6px] font-mono text-[11px] font-semibold',
                                opt.isCorrect ? 'bg-attained text-accent-fg' : 'bg-surface text-muted ring-1 ring-line ring-inset',
                              )}
                            >
                              {String.fromCharCode(65 + idx)}
                            </span>
                            <span className="min-w-0 font-medium text-ink">
                              <MathText text={opt.text} />
                            </span>
                          </div>
                          {pct !== null && (
                            <span className="shrink-0 text-xs font-semibold text-ink tabular-nums">
                              {count} ({pct}%)
                            </span>
                          )}
                        </div>
                        {pct !== null && (
                          <ProgressBar
                            className="mt-2.5"
                            value={pct}
                            tone={opt.isCorrect ? 'attained' : opt.misconceptionId ? 'gap' : 'accent'}
                            label={t('Option {letter} share', { letter: String.fromCharCode(65 + idx) })}
                          />
                        )}
                        <p className="m-0 mt-2 text-xs text-muted">
                          {opt.isCorrect ? (
                            t('Correct answer')
                          ) : opt.misconceptionId ? (
                            <>
                              {t('Diagnostic tag')}: <span className="font-mono text-accent-text">{opt.misconceptionId}</span>
                            </>
                          ) : (
                            t('Non-diagnostic distractor')
                          )}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="m-0 text-sm leading-6 text-muted">
                {t('No question is currently active. Click Publish on any approved question in the queue below to send it to all connected student devices in real time.')}
              </p>
            )}
          </SectionCard>

          <SectionCard
            title={t('Diagnostic Question Queue')}
            description={t('Only teacher-approved questions can be published live to students.')}
            padded={false}
            actions={
              <div className="no-print flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => onNavigateTab('create')}>
                  <Plus className="size-3.5" aria-hidden />
                  <span>{t('Create Question')}</span>
                </Button>
                <Button variant="ghost" size="sm" onClick={() => onNavigateTab('bank')}>
                  <span>{t('Add from Bank')}</span>
                </Button>
              </div>
            }
          >
            {questions.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={<ListOrdered />}
                  title={t('This session does not have any diagnostic questions yet.')}
                  action={
                    <Button variant="primary" onClick={() => onNavigateTab('create')}>
                      <Plus className="size-4" aria-hidden />
                      <span>{t('Add Your First Diagnostic Question')}</span>
                    </Button>
                  }
                />
              </div>
            ) : (
              <ol className="m-0 list-none divide-y divide-line p-0">
                {questions.map((q, idx) => {
                  const isCurrent = session.activeQuestionId === q.id;
                  return (
                    <li
                      key={q.id}
                      className={cn(
                        'flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start sm:justify-between',
                        isCurrent && 'bg-accent-soft/40',
                      )}
                    >
                      <div className="flex min-w-0 gap-3">
                        <span
                          className={cn(
                            'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-[8px] font-mono text-xs font-semibold tabular-nums',
                            isCurrent ? 'bg-accent text-accent-fg' : 'bg-subtle text-muted',
                          )}
                        >
                          Q{idx + 1}
                        </span>
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge size="sm" tone="neutral" className="capitalize">{q.difficulty}</Badge>
                            <Badge size="sm" tone="neutral" className="capitalize">{q.sourceType.replace('_', ' ')}</Badge>
                            {q.isVerification && <Badge size="sm" tone="formative">{t('Verification Check')}</Badge>}
                            {isCurrent && <Badge size="sm" tone="accent">{t('Active on Student Devices')}</Badge>}
                          </div>
                          <div className="text-sm leading-6 font-medium text-ink">
                            <MathText text={q.text} />
                          </div>
                          <p className="m-0 text-xs text-muted">
                            <span className="text-faint">{t('Objective')}:</span> {q.learningObjective}
                          </p>
                        </div>
                      </div>

                      <div className="no-print flex shrink-0 flex-wrap items-center gap-1.5 pl-10 sm:pl-0">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void onToggleApproveQuestion(q)}
                          disabled={busy}
                          className={q.approved ? 'text-attained' : 'text-partial'}
                        >
                          <CheckCircle2 className="size-3.5" aria-hidden />
                          <span>{q.approved ? t('Approved') : t('Approve Draft')}</span>
                        </Button>

                        <Button
                          size="sm"
                          variant="primary"
                          disabled={!q.approved || busy}
                          onClick={() => void onTransition('QUESTION_ACTIVE', q.id)}
                        >
                          <Play className="size-3.5" aria-hidden />
                          <span>{isCurrent && session.state === 'QUESTION_ACTIVE' ? t('Republish') : t('Publish')}</span>
                        </Button>

                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={t('Move question {n} up', { n: idx + 1 })}
                          disabled={idx === 0 || busy}
                          onClick={() => void moveQuestion(idx, -1)}
                        >
                          <ArrowUp />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={t('Move question {n} down', { n: idx + 1 })}
                          disabled={idx === questions.length - 1 || busy}
                          onClick={() => void moveQuestion(idx, 1)}
                        >
                          <ArrowDown />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          className="hover:text-gap"
                          aria-label={t('Remove question {n}', { n: idx + 1 })}
                          disabled={isCurrent && session.state === 'QUESTION_ACTIVE'}
                          onClick={() =>
                            void onReorderOrDelete('delete', { questionId: q.id })
                          }
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  );
};
